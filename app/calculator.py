from decimal import Decimal, ROUND_HALF_UP


def calculate_monthly_payment(
    amount: int,
    term_months: int,
    annual_rate: float) -> Decimal:

    principal = Decimal(amount)

    monthly_rate = (
        Decimal(str(annual_rate)) / Decimal('1200')
    )

    if monthly_rate == 0:
        payment = principal / term_months

    else:
        payment = (
            principal * monthly_rate
            / (
                1 - (1 + monthly_rate) ** (-term_months)
            )
        )

    return payment.quantize(
        Decimal('0.01'),
        rounding=ROUND_HALF_UP
    )