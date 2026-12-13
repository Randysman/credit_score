from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Integer, String, create_engine, func, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


class Base(DeclarativeBase):
    pass


class ApplicationRecord(Base):
    __tablename__ = 'credit_applications'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    application_type: Mapped[str] = mapped_column(String(16))
    age: Mapped[int] = mapped_column(Integer)
    monthly_income: Mapped[float | None] = mapped_column(Float)
    debt_ratio: Mapped[float | None] = mapped_column(Float)
    revolving_utilization: Mapped[float | None] = mapped_column(Float)
    default_probability: Mapped[float] = mapped_column(Float)
    risk_class: Mapped[str] = mapped_column(String(8), index=True)
    threshold: Mapped[float] = mapped_column(Float)


class ApplicationRepository:
    def __init__(self, database_url: str):
        self.engine = create_engine(database_url, pool_pre_ping=True)
        self.sessions = sessionmaker(self.engine, expire_on_commit=False)

    def initialize(self) -> None:
        Base.metadata.create_all(self.engine)

    def save(self, data: dict, prediction: dict, application_type: str) -> None:
        with self.sessions.begin() as session:
            session.add(ApplicationRecord(
                application_type=application_type,
                age=data['age'],
                monthly_income=data.get('MonthlyIncome'),
                debt_ratio=data.get('DebtRatio'),
                revolving_utilization=data.get('RevolvingUtilizationOfUnsecuredLines'),
                default_probability=prediction['default_probability'],
                risk_class=prediction['risk_class'],
                threshold=prediction['threshold'],
            ))

    def summary(self) -> dict:
        with self.sessions() as session:
            total = session.scalar(select(func.count()).select_from(ApplicationRecord)) or 0
            high = session.scalar(select(func.count()).select_from(ApplicationRecord).where(ApplicationRecord.risk_class == 'high')) or 0
            quick = session.scalar(select(func.count()).select_from(ApplicationRecord).where(ApplicationRecord.application_type == 'quick')) or 0
            average = session.scalar(select(func.avg(ApplicationRecord.default_probability))) or 0
            recent = session.scalars(select(ApplicationRecord).order_by(
                ApplicationRecord.created_at.desc(), ApplicationRecord.id.desc()
            ).limit(100)).all()
            return {
                'total': total,
                'high_risk': high,
                'low_risk': total - high,
                'quick': quick,
                'average_probability': float(average),
                'applications': [
                    {
                        'id': row.id,
                        'created_at': row.created_at.isoformat() if row.created_at else None,
                        'type': row.application_type,
                        'age': row.age,
                        'monthly_income': row.monthly_income,
                        'debt_ratio': row.debt_ratio,
                        'revolving_utilization': row.revolving_utilization,
                        'threshold': row.threshold,
                        'probability': row.default_probability,
                        'risk_class': row.risk_class,
                    }
                    for row in recent
                ],
            }
