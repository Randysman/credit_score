from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator
)


class CreditApplication(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True,
        extra='forbid',
        allow_inf_nan=False,
        strict=True
    )

    RevolvingUtilizationOfUnsecuredLines: float = Field(
        ge=0,
        description='Utilization of unsecured credit lines'
    )

    age: int = Field(
        ge=18,
        le=120,
        description='Age of the borrower'
    )

    NumberOfTime30_59DaysPastDueNotWorse: int = Field(
        alias='NumberOfTime30-59DaysPastDueNotWorse',
        ge=0,
        description='Number of 30-59 day past due events'
    )

    DebtRatio: float = Field(
        ge=0,
        description='Debt ratio'
    )

    MonthlyIncome: float = Field(
        ge=0,
        description='Monthly income'
    )

    NumberOfOpenCreditLinesAndLoans: int = Field(
        ge=0,
        description='Number of open credit lines and loans'
    )

    NumberOfTimes90DaysLate: int = Field(
        ge=0,
        description='Number of 90+ day late events'
    )

    NumberRealEstateLoansOrLines: int = Field(
        ge=0,
        description='Number of real estate loans or credit lines'
    )

    NumberOfTime60_89DaysPastDueNotWorse: int = Field(
        alias='NumberOfTime60-89DaysPastDueNotWorse',
        ge=0,
        description='Number of 60-89 day past due events'
    )

    NumberOfDependents: int = Field(
        ge=0,
        description='Number of dependents'
    )

    @field_validator(
        'NumberOfTime30_59DaysPastDueNotWorse',
        'NumberOfTime60_89DaysPastDueNotWorse',
        'NumberOfTimes90DaysLate'
    )
    @classmethod
    def validate_delinquency_count(cls, value: int) -> int:
        if value in (96, 98):
            raise ValueError(
                'Reserved delinquency values are not allowed'
            )

        return value


class LoanParameters(BaseModel):
    model_config = ConfigDict(
        extra='forbid',
        allow_inf_nan=False,
        strict=True
    )

    amount: int = Field(
        ge=10000,
        le=5000000,
        description='Requested loan amount in RUB'
    )

    term_months: int = Field(
        ge=3,
        le=84,
        description='Loan term in months'
    )

    annual_rate: float = Field(
        ge=0,
        le=100,
        multiple_of=0.1,
        description='Annual interest rate in percent'
    )


class CreditRequest(CreditApplication):
    loan: LoanParameters


class PredictionResponse(BaseModel):
    status: Literal['preapproved', 'not_preapproved']
    is_preliminary: bool = True


class ModelMetrics(BaseModel):
    roc_auc: float
    pr_auc: float
    brier_score: float


class ModelInfoResponse(BaseModel):
    model_name: str
    model_version: str
    model_type: str
    threshold: float
    target: str
    positive_class: int
    metrics: ModelMetrics