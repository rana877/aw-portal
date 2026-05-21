from typing import List, Optional
from datetime import date
from decimal import Decimal
import io
import os
import zipfile
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse, FileResponse
from sqlalchemy.orm import Session
import models
import schemas
import auth
from database import get_db
from pdf.sacs_generator import generate_sacs_pdf
from pdf.tcc_generator import generate_tcc_pdf

router = APIRouter(prefix="", tags=["reports"])

# --- Calculations Helper ---

def calculate_report_metrics_internal(report: models.QuarterlyReport, db: Session):
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    sacs_data = db.query(models.SacsData).filter(models.SacsData.report_id == report.id).first()
    balances = db.query(models.ReportBalance).filter(models.ReportBalance.report_id == report.id).all()
    
    # SACS calculations
    inflow = sacs_data.inflow if sacs_data else Decimal("0.00")
    outflow = sacs_data.outflow if sacs_data else Decimal("0.00")
    excess = inflow - outflow
    
    pr_target = client.private_reserve_target if client else Decimal("0.00")
    
    # TCC calculations
    client1_retirement_total = Decimal("0.00")
    client2_retirement_total = Decimal("0.00")
    non_retirement_total = Decimal("0.00")
    trust_value = Decimal("0.00")
    liabilities_total = Decimal("0.00")
    
    for rb in balances:
        acc = rb.account
        bal = rb.balance or Decimal("0.00")
        if acc.account_type == models.AccountType.retirement:
            if acc.owner == models.OwnerType.client1:
                client1_retirement_total += bal
            elif acc.owner == models.OwnerType.client2:
                client2_retirement_total += bal
            elif acc.owner == models.OwnerType.joint:
                # Joint retirement accounts split 50/50
                split_bal = bal / 2
                client1_retirement_total += split_bal
                client2_retirement_total += split_bal
        elif acc.account_type == models.AccountType.non_retirement:
            non_retirement_total += bal
        elif acc.account_type == models.AccountType.trust:
            trust_value += bal
        elif acc.account_type == models.AccountType.liability:
            liabilities_total += bal
            
    grand_total = client1_retirement_total + client2_retirement_total + non_retirement_total + trust_value
    
    return {
        "sacs": {
            "inflow": inflow,
            "outflow": outflow,
            "excess": excess,
            "private_reserve_target": pr_target
        },
        "tcc": {
            "client1_retirement_total": client1_retirement_total,
            "client2_retirement_total": client2_retirement_total,
            "non_retirement_total": non_retirement_total,
            "trust_value": trust_value,
            "grand_total": grand_total,
            "liabilities_total": liabilities_total
        }
    }

# --- Report Management for Clients ---

@router.post("/reports/start/{client_id}")
def start_quarterly_report(
    client_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    # Verify active client exists
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
        
    # Auto-detect current quarter and year
    today_dt = date.today()
    curr_year = today_dt.year
    curr_quarter = (today_dt.month - 1) // 3 + 1

    # Always create a fresh draft report — never reuse an existing one
    db_report = models.QuarterlyReport(
        client_id=client_id,
        report_date=today_dt,
        quarter=curr_quarter,
        year=curr_year,
        status=models.ReportStatus.draft
    )
    db.add(db_report)
    db.commit()
    db.refresh(db_report)

    # Seed SacsData for this fresh report
    sacs = models.SacsData(
        report_id=db_report.id,
        inflow=client.monthly_salary or Decimal("0.00"),
        outflow=client.monthly_expense_budget or Decimal("0.00"),
        private_reserve_balance=Decimal("0.00"),
        schwab_balance=Decimal("0.00"),
        private_reserve_target=client.private_reserve_target
    )
    db.add(sacs)
    db.commit()
    db.refresh(sacs)

    # Pre-populate active accounts balances from last known values
    active_accounts = db.query(models.Account).filter(
        models.Account.client_id == client_id,
        models.Account.is_active == True
    ).all()

    for acc in active_accounts:
        last_balance = db.query(models.ReportBalance).join(models.QuarterlyReport).filter(
            models.QuarterlyReport.client_id == client_id,
            models.QuarterlyReport.id != db_report.id,
            models.ReportBalance.account_id == acc.id
        ).order_by(models.QuarterlyReport.report_date.desc(), models.QuarterlyReport.id.desc()).first()

        db_bal = models.ReportBalance(
            report_id=db_report.id,
            account_id=acc.id,
            balance=last_balance.balance if last_balance else Decimal("0.00"),
            cash_balance=last_balance.cash_balance if last_balance else None,
            zillow_value=last_balance.zillow_value if last_balance else None,
            is_carried_forward=last_balance.is_carried_forward if last_balance else False
        )
        db.add(db_bal)

    db.commit()

    return get_quarterly_report_details(db_report.id, db)

@router.get("/clients/{client_id}/reports", response_model=List[schemas.QuarterlyReportResponse])
def list_client_reports(
    client_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    # Verify active client exists
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
    return db.query(models.QuarterlyReport).filter(models.QuarterlyReport.client_id == client_id).all()

# --- Single Report CRUD & Form ---

@router.get("/reports/{report_id}")
def get_quarterly_report_details(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    balances = db.query(models.ReportBalance).filter(models.ReportBalance.report_id == report_id).all()
    sacs_data = db.query(models.SacsData).filter(models.SacsData.report_id == report_id).first()
    
    # Grab all active accounts for the client
    active_accounts = db.query(models.Account).filter(
        models.Account.client_id == report.client_id,
        models.Account.is_active == True
    ).all()
    
    account_balances = []
    empty_fields = []
    
    for acc in active_accounts:
        # Find current balance in this report
        curr_bal = next((b for b in balances if b.account_id == acc.id), None)
        
        # Find previous report balance for reference
        last_bal = db.query(models.ReportBalance).join(models.QuarterlyReport).filter(
            models.QuarterlyReport.client_id == report.client_id,
            models.QuarterlyReport.id != report_id,
            models.QuarterlyReport.report_date <= report.report_date,
            models.ReportBalance.account_id == acc.id
        ).order_by(models.QuarterlyReport.report_date.desc(), models.QuarterlyReport.id.desc()).first()
        
        last_val = last_bal.balance if last_bal else Decimal("0.00")
        last_cash = last_bal.cash_balance if last_bal else None
        last_zillow = last_bal.zillow_value if last_bal else None
        
        if acc.account_type in [models.AccountType.retirement, models.AccountType.non_retirement]:
            if not curr_bal or curr_bal.balance is None or curr_bal.balance <= Decimal("0.00"):
                empty_fields.append("balance")
        elif acc.account_type == models.AccountType.trust:
            if not curr_bal or curr_bal.zillow_value is None or curr_bal.zillow_value <= Decimal("0.00"):
                empty_fields.append("zillow_value")
            
        account_balances.append({
            "account_id": acc.id,
            "account_subtype": acc.account_subtype,
            "account_type": acc.account_type,
            "owner": acc.owner,
            "account_last4": acc.account_last4,
            "interest_rate": acc.interest_rate,
            "current_balance": {
                "balance": curr_bal.balance if curr_bal else Decimal("0.00"),
                "cash_balance": curr_bal.cash_balance if curr_bal else None,
                "zillow_value": curr_bal.zillow_value if curr_bal else None,
                "is_carried_forward": curr_bal.is_carried_forward if curr_bal else False
            },
            "last_known_balance": {
                "balance": last_val,
                "cash_balance": last_cash,
                "zillow_value": last_zillow
            }
        })
        
    if not sacs_data:
        empty_fields.append("private_reserve_balance")
        empty_fields.append("schwab_balance")
    else:
        if sacs_data.private_reserve_balance is None:
            empty_fields.append("private_reserve_balance")
        if sacs_data.schwab_balance is None:
            empty_fields.append("schwab_balance")
        
    return {
        "report_id": report.id,
        "quarter": report.quarter,
        "year": report.year,
        "report_date": report.report_date,
        "status": report.status,
        "client": {
            "id": client.id,
            "full_name": client.full_name,
            "spouse_name": client.spouse_name,
            "monthly_salary": client.monthly_salary,
            "monthly_expense_budget": client.monthly_expense_budget,
            "insurance_deductibles": client.insurance_deductibles,
            "private_reserve_target": client.private_reserve_target
        },
        "sacs_data": {
            "inflow": sacs_data.inflow if sacs_data else Decimal("0.00"),
            "outflow": sacs_data.outflow if sacs_data else Decimal("0.00"),
            "private_reserve_balance": sacs_data.private_reserve_balance if sacs_data else Decimal("0.00"),
            "schwab_balance": sacs_data.schwab_balance if sacs_data else Decimal("0.00"),
            "private_reserve_target": sacs_data.private_reserve_target if sacs_data else Decimal("0.00")
        },
        "account_balances": account_balances,
        "empty_fields": empty_fields,
        "calculations": calculate_report_metrics_internal(report, db)
    }

@router.put("/reports/{report_id}", response_model=schemas.QuarterlyReportResponse)
def update_report_metadata(
    report_id: int,
    report_in: schemas.QuarterlyReportUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    update_data = report_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(report, field, value)
        
    # If report is completed, update client's last_report_date
    if report_in.status == models.ReportStatus.complete:
        client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
        if client:
            client.last_report_date = report.report_date
            
    db.commit()
    db.refresh(report)
    return report

@router.delete("/reports/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
    db.delete(report)
    db.commit()
    return

# --- Report Balances & SACS Real-time Entries ---

@router.put("/reports/{report_id}/balances")
def update_report_balances(
    report_id: int,
    payload: schemas.BalancesUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    # Clear out existing balance entries first to prevent primary key duplicates
    db.query(models.ReportBalance).filter(models.ReportBalance.report_id == report_id).delete()
    
    for b in payload.balances:
        # Verify account belongs to client
        acc = db.query(models.Account).filter(
            models.Account.id == b.account_id,
            models.Account.client_id == report.client_id
        ).first()
        
        if not acc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Account with id {b.account_id} does not exist or does not belong to the report client."
            )
            
        db_bal = models.ReportBalance(
            report_id=report_id,
            account_id=b.account_id,
            balance=b.balance,
            cash_balance=b.cash_balance,
            zillow_value=b.zillow_value,
            is_carried_forward=b.is_carried_forward
        )
        db.add(db_bal)
        
    # Update SACS reserve & brokerage balances if passed in the payload
    sacs = db.query(models.SacsData).filter(models.SacsData.report_id == report_id).first()
    if sacs:
        if payload.private_reserve_balance is not None:
            sacs.private_reserve_balance = payload.private_reserve_balance
        if payload.schwab_balance is not None:
            sacs.schwab_balance = payload.schwab_balance
            
    db.commit()
    return {"message": "Report balances successfully updated", "calculations": calculate_report_metrics_internal(report, db)}

@router.put("/reports/{report_id}/sacs")
def update_sacs_data_endpoint(
    report_id: int,
    payload: schemas.SacsDataUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    sacs = db.query(models.SacsData).filter(models.SacsData.report_id == report_id).first()
    if not sacs:
        sacs = models.SacsData(report_id=report_id)
        db.add(sacs)
        
    sacs.inflow = payload.inflow
    sacs.outflow = payload.outflow
    sacs.private_reserve_balance = payload.private_reserve_balance
    sacs.schwab_balance = payload.schwab_balance
    sacs.private_reserve_target = payload.private_reserve_target
    
    db.commit()
    db.refresh(sacs)
    
    calcs = calculate_report_metrics_internal(report, db)
    return {
        "sacs_data": {
            "inflow": sacs.inflow,
            "outflow": sacs.outflow,
            "private_reserve_balance": sacs.private_reserve_balance,
            "schwab_balance": sacs.schwab_balance,
            "private_reserve_target": sacs.private_reserve_target,
            "excess": calcs["sacs"]["excess"]
        },
        "calculations": calcs
    }

@router.get("/reports/{report_id}/calculations")
def get_report_calculations(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    return calculate_report_metrics_internal(report, db)

@router.get("/reports/{report_id}/last-values")
def get_report_last_values(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    prev_report = db.query(models.QuarterlyReport).filter(
        models.QuarterlyReport.client_id == report.client_id,
        models.QuarterlyReport.id != report_id,
        models.QuarterlyReport.report_date <= report.report_date
    ).order_by(models.QuarterlyReport.report_date.desc(), models.QuarterlyReport.id.desc()).first()
    
    if not prev_report:
        return {"previous_report_id": None, "balances": []}
        
    prev_balances = db.query(models.ReportBalance).filter(models.ReportBalance.report_id == prev_report.id).all()
    
    return {
        "previous_report_id": prev_report.id,
        "quarter": prev_report.quarter,
        "year": prev_report.year,
        "report_date": prev_report.report_date,
        "balances": [
            {
                "account_id": b.account_id,
                "account_subtype": b.account.account_subtype,
                "account_last4": b.account.account_last4,
                "balance": b.balance,
                "cash_balance": b.cash_balance,
                "zillow_value": b.zillow_value,
                "is_carried_forward": b.is_carried_forward
            }
            for b in prev_balances
        ]
    }

# --- PDF Generation Responses ---

@router.get("/reports/{report_id}/pdf/sacs")
def get_sacs_pdf_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    sacs_data = db.query(models.SacsData).filter(models.SacsData.report_id == report_id).first()
    if not sacs_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="SACS data has not been configured/saved for this report yet."
        )
        
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    
    report_data = {
        "report_date": report.report_date,
        "client": {
            "first_name": client.first_name,
            "last_name": client.last_name,
            "spouse_first_name": client.spouse_first_name,
            "spouse_last_name": client.spouse_last_name,
            "monthly_expense_budget": client.monthly_expense_budget,
            "insurance_deductibles": client.insurance_deductibles,
            "floor_amount": client.floor_amount
        },
        "sacs_data": {
            "inflow": sacs_data.inflow,
            "outflow": sacs_data.outflow,
            "private_reserve_balance": sacs_data.private_reserve_balance,
            "schwab_balance": sacs_data.schwab_balance,
            "private_reserve_target": sacs_data.private_reserve_target
        }
    }
    
    pdf_bytes = generate_sacs_pdf(report_data)
    
    filename = f"SACS_Q{report.quarter}_{report.year}_{client.last_name}.pdf"
    
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"inline; filename={filename}"}
    )

@router.get("/reports/{report_id}/pdf/tcc")
def get_tcc_pdf_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    balances = db.query(models.ReportBalance).filter(models.ReportBalance.report_id == report_id).all()
    if not balances:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account balances have not been configured/saved for this report yet."
        )
    
    # Deduplicate balances by account_id to prevent duplicate accounts from being rendered
    # (keep the most recently modified balance if duplicates exist)
    seen_accounts = {}
    for rb in balances:
        account_id = rb.account_id
        if account_id not in seen_accounts or rb.id > seen_accounts[account_id].id:
            seen_accounts[account_id] = rb
    balances = list(seen_accounts.values())
        
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    
    report_data = {
        "report_date": report.report_date,
        "quarter": report.quarter,
        "year": report.year,
        "client": {
            "first_name": client.first_name,
            "last_name": client.last_name,
            "spouse_first_name": client.spouse_first_name,
            "spouse_last_name": client.spouse_last_name,
            "client1_dob": client.client1_dob,
            "client2_dob": client.client2_dob,
            "client1_ssn_last4": client.client1_ssn_last4,
            "client2_ssn_last4": client.client2_ssn_last4,
            "client1_age": client.client1_age,
            "client2_age": client.client2_age,
            "property_address": client.property_address
        },
        "balances": [
            {
                "balance": rb.balance,
                "cash_balance": rb.cash_balance,
                # For trust accounts the property value lives in `balance`; use it as
                # zillow_value so the PDF generator computes the trust total correctly.
                "zillow_value": rb.balance if rb.account.account_type == models.AccountType.trust else rb.zillow_value,
                "account": {
                    "account_type": rb.account.account_type.value,
                    "account_subtype": rb.account.account_subtype,
                    "owner": rb.account.owner.value,
                    "account_last4": rb.account.account_last4,
                    "interest_rate": rb.account.interest_rate
                }
            }
            for rb in balances
        ]
    }

    pdf_bytes = generate_tcc_pdf(report_data)
    
    filename = f"TCC_Q{report.quarter}_{report.year}_{client.last_name}.pdf"
    
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"inline; filename={filename}"}
    )


# --- Helper Function for PDF & ZIP Caching ---

def ensure_report_files(report: models.QuarterlyReport, db: Session):
    os.makedirs("pdf_cache", exist_ok=True)
    sacs_path = f"pdf_cache/sacs_{report.id}.pdf"
    tcc_path = f"pdf_cache/tcc_{report.id}.pdf"
    zip_path = f"pdf_cache/both_{report.id}.zip"
    
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {report.client_id} not found"
        )
        
    client_name = f"{client.first_name}{client.last_name}"
    
    # Cache-Miss Resiliency: Re-generate PDFs if they are missing
    if not os.path.exists(sacs_path) or not os.path.exists(tcc_path):
        sacs_data = db.query(models.SacsData).filter(models.SacsData.report_id == report.id).first()
        if not sacs_data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="SACS data has not been configured/saved for this report yet."
            )
            
        balances = db.query(models.ReportBalance).filter(models.ReportBalance.report_id == report.id).all()

        # Deduplicate balances by account_id (keep highest id = most recent entry)
        seen_accounts = {}
        for rb in balances:
            if rb.account_id not in seen_accounts or rb.id > seen_accounts[rb.account_id].id:
                seen_accounts[rb.account_id] = rb
        balances = list(seen_accounts.values())

        # SACS PDF Generation
        sacs_payload = {
            "report_date": report.report_date,
            "client": {
                "first_name": client.first_name,
                "last_name": client.last_name,
                "spouse_first_name": client.spouse_first_name,
                "spouse_last_name": client.spouse_last_name,
                "monthly_expense_budget": client.monthly_expense_budget,
                "insurance_deductibles": client.insurance_deductibles,
                "floor_amount": client.floor_amount
            },
            "sacs_data": {
                "inflow": sacs_data.inflow,
                "outflow": sacs_data.outflow,
                "private_reserve_balance": sacs_data.private_reserve_balance,
                "schwab_balance": sacs_data.schwab_balance,
                "private_reserve_target": sacs_data.private_reserve_target
            }
        }
        sacs_bytes = generate_sacs_pdf(sacs_payload)
        with open(sacs_path, "wb") as f:
            f.write(sacs_bytes)
            
        # TCC PDF Generation
        tcc_payload = {
            "report_date": report.report_date,
            "quarter": report.quarter,
            "year": report.year,
            "client": {
                "first_name": client.first_name,
                "last_name": client.last_name,
                "spouse_first_name": client.spouse_first_name,
                "spouse_last_name": client.spouse_last_name,
                "client1_dob": client.client1_dob,
                "client2_dob": client.client2_dob,
                "client1_ssn_last4": client.client1_ssn_last4,
                "client2_ssn_last4": client.client2_ssn_last4,
                "client1_age": client.client1_age,
                "client2_age": client.client2_age,
                "property_address": client.property_address
            },
            "balances": [
                {
                    "balance": rb.balance,
                    "cash_balance": rb.cash_balance,
                    # For trust accounts the property value lives in `balance`; use it as
                    # zillow_value so the PDF generator computes the trust total correctly.
                    "zillow_value": rb.balance if rb.account.account_type == models.AccountType.trust else rb.zillow_value,
                    "account": {
                        "account_type": rb.account.account_type.value,
                        "account_subtype": rb.account.account_subtype,
                        "owner": rb.account.owner.value,
                        "account_last4": rb.account.account_last4,
                        "interest_rate": rb.account.interest_rate
                    }
                }
                for rb in balances
            ]
        }
        tcc_bytes = generate_tcc_pdf(tcc_payload)
        with open(tcc_path, "wb") as f:
            f.write(tcc_bytes)
            
    # Always rebuild ZIP to guarantee consistency
    if not os.path.exists(zip_path):
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zipf:
            zipf.write(sacs_path, arcname=f"{client_name}_SACS_Q{report.quarter}_{report.year}.pdf")
            zipf.write(tcc_path, arcname=f"{client_name}_TCC_Q{report.quarter}_{report.year}.pdf")
            
    return sacs_path, tcc_path, zip_path, client_name


# --- PDF Download & Generation Endpoints ---

@router.post("/reports/{report_id}/generate")
def generate_report_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    # Validate that all required fields are filled
    details = get_quarterly_report_details(report_id, db, current_user)
    if details.get("empty_fields"):
        import logging
        logger = logging.getLogger("uvicorn.error")
        logger.error(f"Report generation validation failed for report_id={report_id}. Empty/incomplete fields: {details['empty_fields']}")
        print(f"[VALIDATION FAILED] report_id={report_id}, empty_fields={details['empty_fields']}")
        
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "message": f"Cannot generate report. Required fields are missing: {', '.join(details['empty_fields'])}",
                "empty_fields": details["empty_fields"]
            }
        )
        
    # Update report status to complete
    report.status = models.ReportStatus.complete
    
    # Update client's last_report_date
    client = db.query(models.Client).filter(models.Client.id == report.client_id).first()
    if client:
        client.last_report_date = report.report_date
        
    db.commit()
    db.refresh(report)
    
    # Generate and cache report files on disk
    ensure_report_files(report, db)
    
    return {
        "success": True,
        "report_id": report.id,
        "sacs_ready": True,
        "tcc_ready": True
    }

@router.get("/reports/{report_id}/download/sacs")
def download_sacs_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    sacs_path, _, _, client_name = ensure_report_files(report, db)
    filename = f"{client_name}_SACS_Q{report.quarter}_{report.year}.pdf"
    
    return FileResponse(
        path=sacs_path,
        media_type="application/pdf",
        filename=filename
    )

@router.get("/reports/{report_id}/download/tcc")
def download_tcc_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    _, tcc_path, _, client_name = ensure_report_files(report, db)
    filename = f"{client_name}_TCC_Q{report.quarter}_{report.year}.pdf"
    
    return FileResponse(
        path=tcc_path,
        media_type="application/pdf",
        filename=filename
    )

@router.get("/reports/{report_id}/download/both")
def download_both_endpoint(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(models.QuarterlyReport.id == report_id).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found"
        )
        
    _, _, zip_path, client_name = ensure_report_files(report, db)
    filename = f"{client_name}_Reports_Q{report.quarter}_{report.year}.zip"
    
    return FileResponse(
        path=zip_path,
        media_type="application/zip",
        filename=filename
    )

@router.get("/clients/{client_id}/reports/{report_id}/redownload")
def redownload_report_endpoint(
    client_id: int,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    report = db.query(models.QuarterlyReport).filter(
        models.QuarterlyReport.id == report_id,
        models.QuarterlyReport.client_id == client_id
    ).first()
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report with id {report_id} not found for client {client_id}"
        )
        
    # Force regeneration: clean up existing cache files for this report
    sacs_path = f"pdf_cache/sacs_{report_id}.pdf"
    tcc_path = f"pdf_cache/tcc_{report_id}.pdf"
    zip_path = f"pdf_cache/both_{report_id}.zip"
    
    for path in [sacs_path, tcc_path, zip_path]:
        if os.path.exists(path):
            try:
                os.remove(path)
            except Exception:
                pass
                
    _, _, zip_path, client_name = ensure_report_files(report, db)
    filename = f"{client_name}_Reports_Q{report.quarter}_{report.year}.zip"
    
    return FileResponse(
        path=zip_path,
        media_type="application/zip",
        filename=filename
    )
