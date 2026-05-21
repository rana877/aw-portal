from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
import models
import schemas
import auth
from database import get_db

router = APIRouter(prefix="/clients", tags=["clients"])

# Protect all endpoints in this router
@router.post("", response_model=schemas.ClientResponse, status_code=status.HTTP_201_CREATED)
def create_client(
    client_in: schemas.ClientCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    db_client = models.Client(**client_in.model_dump())
    db.add(db_client)
    db.commit()
    db.refresh(db_client)
    return db_client

@router.get("", response_model=List[schemas.ClientResponse])
def list_clients(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    return db.query(models.Client).filter(models.Client.is_active == True).all()

@router.get("/{client_id}", response_model=schemas.ClientDetailResponse)
def get_client(
    client_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
    return client

@router.put("/{client_id}", response_model=schemas.ClientResponse)
def update_client(
    client_id: int,
    client_in: schemas.ClientUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
    
    update_data = client_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(client, field, value)
        
    db.commit()
    db.refresh(client)
    return client

@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
    # Soft delete
    client.is_active = False
    db.commit()
    return

# --- Financial Account Endpoints ---

@router.post("/{client_id}/accounts", response_model=schemas.AccountResponse, status_code=status.HTTP_201_CREATED)
def create_client_account(
    client_id: int,
    account_in: schemas.AccountCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
        
    db_account = models.Account(**account_in.model_dump(), client_id=client_id)
    db.add(db_account)
    db.commit()
    db.refresh(db_account)
    return db_account

@router.put("/{client_id}/accounts/{account_id}", response_model=schemas.AccountResponse)
def update_client_account(
    client_id: int,
    account_id: int,
    account_in: schemas.AccountUpdate,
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
        
    account = db.query(models.Account).filter(
        models.Account.id == account_id,
        models.Account.client_id == client_id
    ).first()
    
    if not account:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account with id {account_id} not found for this client"
        )
        
    update_data = account_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(account, field, value)
        
    db.commit()
    db.refresh(account)
    return account

@router.delete("/{client_id}/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client_account(
    client_id: int,
    account_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_user)
):
    client = db.query(models.Client).filter(
        models.Client.id == client_id,
        models.Client.is_active == True
    ).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with id {client_id} not found"
        )
        
    account = db.query(models.Account).filter(
        models.Account.id == account_id,
        models.Account.client_id == client_id
    ).first()
    
    if not account:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account with id {account_id} not found for this client"
        )
        
    db.delete(account)
    db.commit()
    return
