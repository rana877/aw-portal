import enum
from datetime import datetime, date
from decimal import Decimal
from typing import Optional
from sqlalchemy import (
    Column,
    Integer,
    String,
    DateTime,
    Date,
    Numeric,
    Boolean,
    ForeignKey,
    Enum as SQLEnum,
)
from sqlalchemy.orm import relationship
from database import Base

class AccountType(str, enum.Enum):
    retirement = "retirement"
    non_retirement = "non_retirement"
    trust = "trust"
    liability = "liability"

class OwnerType(str, enum.Enum):
    client1 = "client1"
    client2 = "client2"
    joint = "joint"

class ReportStatus(str, enum.Enum):
    draft = "draft"
    complete = "complete"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

class Client(Base):
    __tablename__ = "clients"

    id = Column(Integer, primary_key=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    
    first_name = Column(String, nullable=False)
    last_name = Column(String, nullable=False)
    spouse_first_name = Column(String, nullable=True)
    spouse_last_name = Column(String, nullable=True)
    
    client1_dob = Column(Date, nullable=False)
    client2_dob = Column(Date, nullable=True)
    
    client1_ssn_last4 = Column(String(4), nullable=False)
    client2_ssn_last4 = Column(String(4), nullable=True)
    
    monthly_salary = Column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
    monthly_expense_budget = Column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
    insurance_deductibles = Column(Numeric(15, 2), default=Decimal("0.00"), nullable=False)
    floor_amount = Column(Numeric(15, 2), default=Decimal("1000.00"), nullable=False)
    property_address = Column(String, nullable=True)
    last_report_date = Column(Date, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)

    # Relationships
    accounts = relationship("Account", back_populates="client", cascade="all, delete-orphan")
    reports = relationship("QuarterlyReport", back_populates="client", cascade="all, delete-orphan")

    @property
    def client1_age(self) -> Optional[int]:
        if not self.client1_dob:
            return None
        today = date.today()
        return today.year - self.client1_dob.year - ((today.month, today.day) < (self.client1_dob.month, self.client1_dob.day))

    @property
    def client2_age(self) -> Optional[int]:
        if not self.client2_dob:
            return None
        today = date.today()
        return today.year - self.client2_dob.year - ((today.month, today.day) < (self.client2_dob.month, self.client2_dob.day))

    @property
    def private_reserve_target(self) -> Decimal:
        monthly_exp = self.monthly_expense_budget or Decimal("0.00")
        deductibles = self.insurance_deductibles or Decimal("0.00")
        return Decimal("6") * monthly_exp + deductibles

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}"

    @property
    def spouse_name(self) -> Optional[str]:
        if self.spouse_first_name or self.spouse_last_name:
            first = self.spouse_first_name or ""
            last = self.spouse_last_name or ""
            return f"{first} {last}".strip()
        return None

    @property
    def total_accounts_count(self) -> int:
        return len([a for a in self.accounts if a.is_active])

    @property
    def days_since_last_report(self) -> Optional[int]:
        if not self.last_report_date:
            return None
        return (date.today() - self.last_report_date).days

class Account(Base):
    __tablename__ = "accounts"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    
    account_type = Column(SQLEnum(AccountType, name="account_type_enum"), nullable=False)
    account_subtype = Column(String, nullable=False)  # IRA, Roth IRA, 401K, Brokerage, Joint, etc.
    owner = Column(SQLEnum(OwnerType, name="owner_enum"), nullable=False)
    account_last4 = Column(String(4), nullable=True)
    interest_rate = Column(Numeric(5, 2), nullable=True)  # primarily for liabilities
    is_active = Column(Boolean, default=True, nullable=False)

    # Relationships
    client = relationship("Client", back_populates="accounts")
    balances = relationship("ReportBalance", back_populates="account", cascade="all, delete-orphan")

class QuarterlyReport(Base):
    __tablename__ = "quarterly_reports"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    report_date = Column(Date, nullable=False)
    quarter = Column(Integer, nullable=False)  # 1, 2, 3, 4
    year = Column(Integer, nullable=False)
    status = Column(SQLEnum(ReportStatus, name="report_status_enum", default=ReportStatus.draft), nullable=False)

    # Relationships
    client = relationship("Client", back_populates="reports")
    balances = relationship("ReportBalance", back_populates="report", cascade="all, delete-orphan")
    sacs_data = relationship("SacsData", back_populates="report", uselist=False, cascade="all, delete-orphan")

class ReportBalance(Base):
    __tablename__ = "report_balances"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(Integer, ForeignKey("quarterly_reports.id", ondelete="CASCADE"), nullable=False)
    account_id = Column(Integer, ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False)
    
    balance = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    cash_balance = Column(Numeric(15, 2), nullable=True)  # for investment accounts
    zillow_value = Column(Numeric(15, 2), nullable=True)  # for trust/property
    is_carried_forward = Column(Boolean, default=False, nullable=False)

    # Relationships
    report = relationship("QuarterlyReport", back_populates="balances")
    account = relationship("Account", back_populates="balances")

class SacsData(Base):
    __tablename__ = "sacs_data"

    id = Column(Integer, primary_key=True, index=True)
    report_id = Column(Integer, ForeignKey("quarterly_reports.id", ondelete="CASCADE"), nullable=False)
    
    inflow = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    outflow = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    private_reserve_balance = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    schwab_balance = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))
    private_reserve_target = Column(Numeric(15, 2), nullable=False, default=Decimal("0.00"))

    # Relationships
    report = relationship("QuarterlyReport", back_populates="sacs_data")

    @property
    def excess(self) -> Decimal:
        inflow = self.inflow or Decimal("0.00")
        outflow = self.outflow or Decimal("0.00")
        return inflow - outflow
