from decimal import Decimal
from app.calculator import calculate_monthly_payment
from app.schemas import LoanParameters


def evaluate_affordability(monthly_income, debt_ratio, loan) -> dict:
    income = Decimal(str(monthly_income))
    current_debt_ratio = Decimal(str(debt_ratio))

    monthly_payment = calculate_monthly_payment(
        amount=loan.amount,
        term_months=loan.term_months,
        annual_rate=loan.annual_rate
    )

    current_obligations = (income * current_debt_ratio)
    total_obligations = (current_obligations + monthly_payment)
    remaining_income = (income - total_obligations)
    projected_debt_ratio = (total_obligations / income if income > 0 else None)

    is_affordable = (income > 0 and total_obligations < income)

    return {
        'is_affordable': is_affordable,
        'monthly_payment': monthly_payment,
        'current_obligations': current_obligations,
        'total_obligations': total_obligations,
        'remaining_income': remaining_income,
        'projected_debt_ratio': projected_debt_ratio
    }