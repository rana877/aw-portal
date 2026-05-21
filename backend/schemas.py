from datetime import datetime, date
from decimal import Decimal
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field
from models import AccountType, OwnerType, ReportStatus

# User Schemas
class UserBase(BaseModel):
    username: str

class UserCreate(UserBase):
    password: str

class UserResponse(UserBase):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# Account Schemas
class AccountBase(BaseModel):
    account_type: AccountType
    account_subtype: str
    owner: OwnerType
    account_last4: Optional[str] = Field(None, max_length=4)
    interest_rate: Optional[Decimal] = None
    is_active: bool = True

class AccountCreate(AccountBase):
    pass

class AccountUpdate(BaseModel):
    account_type: Optional[AccountType] = None
    account_subtype: Optional[str] = None
    owner: Optional[OwnerType] = None
    account_last4: Optional[str] = None
    interest_rate: Optional[Decimal] = None
    is_active: Optional[bool] = None

class AccountResponse(AccountBase):
    id: int
    client_id: int

    model_config = ConfigDict(from_attributes=True)

# Client Schemas
class ClientBase(BaseModel):
    first_name: str
    last_name: str
    spouse_first_name: Optional[str] = None
    spouse_last_name: Optional[str] = None
    client1_dob: date
    client2_dob: Optional[date] = None
    client1_ssn_last4: str = Field(..., max_length=4)
    client2_ssn_last4: Optional[str] = Field(None, max_length=4)
    monthly_salary: Decimal = Decimal("0.00")
    monthly_expense_budget: Decimal = Decimal("0.00")
    insurance_deductibles: Decimal = Decimal("0.00")
    floor_amount: Decimal = Decimal("1000.00")
    property_address: Optional[str] = None

class ClientCreate(ClientBase):
    pass

class ClientUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    spouse_first_name: Optional[str] = None
    spouse_last_name: Optional[str] = None
    client1_dob: Optional[date] = None
    client2_dob: Optional[date] = None
    client1_ssn_last4: Optional[str] = None
    client2_ssn_last4: Optional[str] = None
    monthly_salary: Optional[Decimal] = None
    monthly_expense_budget: Optional[Decimal] = None
    insurance_deductibles: Optional[Decimal] = None
    floor_amount: Optional[Decimal] = None
    property_address: Optional[str] = None

class ClientResponse(ClientBase):
    id: int
    created_at: datetime
    updated_at: datetime
    last_report_date: Optional[date] = None
    is_active: bool
    
    # Auto-calculated properties read from model properties
    client1_age: Optional[int] = None
    client2_age: Optional[int] = None
    private_reserve_target: Decimal
    
    full_name: str
    spouse_name: Optional[str] = None
    total_accounts_count: int
    days_since_last_report: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)

class ClientDetailResponse(ClientResponse):
    accounts: List[AccountResponse] = []

    model_config = ConfigDict(from_attributes=True)

# SacsData Schemas
class SacsDataBase(BaseModel):
    inflow: Decimal = Decimal("0.00")
    outflow: Decimal = Decimal("0.00")
    private_reserve_balance: Decimal = Decimal("0.00")
    schwab_balance: Decimal = Decimal("0.00")
    private_reserve_target: Decimal = Decimal("0.00")

class SacsDataCreate(SacsDataBase):
    pass

class SacsDataResponse(SacsDataBase):
    id: int
    report_id: int
    excess: Decimal  # auto-computed property from model

    model_config = ConfigDict(from_attributes=True)

# ReportBalance Schemas
class ReportBalanceBase(BaseModel):
    balance: Decimal = Decimal("0.00")
    cash_balance: Optional[Decimal] = None
    zillow_value: Optional[Decimal] = None
    is_carried_forward: bool = False

class ReportBalanceCreate(ReportBalanceBase):
    account_id: int

class ReportBalanceResponse(ReportBalanceBase):
    id: int
    report_id: int
    account_id: int
    account: Optional[AccountResponse] = None

    model_config = ConfigDict(from_attributes=True)

# QuarterlyReport Schemas
class QuarterlyReportBase(BaseModel):
    report_date: date
    quarter: int
    year: int
    status: ReportStatus = ReportStatus.draft

class QuarterlyReportCreate(QuarterlyReportBase):
    pass

class QuarterlyReportUpdate(BaseModel):
    report_date: Optional[date] = None
    quarter: Optional[int] = None
    year: Optional[int] = None
    status: Optional[ReportStatus] = None

class QuarterlyReportResponse(QuarterlyReportBase):
    id: int
    client_id: int
    created_at: datetime
    balances: List[ReportBalanceResponse] = []
    sacs_data: Optional[SacsDataResponse] = None

    model_config = ConfigDict(from_attributes=True)

class ReportBalanceUpdateItem(BaseModel):
    account_id: int
    balance: Decimal
    cash_balance: Optional[Decimal] = None
    zillow_value: Optional[Decimal] = None
    is_carried_forward: bool = False

class BalancesUpdateRequest(BaseModel):
    balances: List[ReportBalanceUpdateItem]
    private_reserve_balance: Optional[Decimal] = None
    schwab_balance: Optional[Decimal] = None

class SacsDataUpdate(BaseModel):
    inflow: Decimal
    outflow: Decimal
    private_reserve_balance: Decimal
    schwab_balance: Decimal
    private_reserve_target: Decimal
