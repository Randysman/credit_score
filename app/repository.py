from datetime import datetime

from sqlalchemy import DateTime, Float, Integer, String, create_engine, func, select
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
    is_preapproved: Mapped[bool | None] = mapped_column(nullable=True)


class ApplicationRepository:
    def __init__(self, database_url: str):
        self.engine = create_engine(database_url, pool_pre_ping=True)
        self.sessions = sessionmaker(self.engine, expire_on_commit=False)

    def initialize(self) -> None:
        Base.metadata.create_all(self.engine)

    def save(self, data: dict, prediction: dict, is_preapproved: bool) -> None:
        with self.sessions.begin() as session:
            session.add(ApplicationRecord(
                application_type='full',
                age=data['age'],
                monthly_income=data['MonthlyIncome'],
                debt_ratio=data['DebtRatio'],
                revolving_utilization=data['RevolvingUtilizationOfUnsecuredLines'],
                default_probability=prediction['default_probability'],
                risk_class=prediction['risk_class'],
                threshold=prediction['threshold'],
                is_preapproved=is_preapproved
            ))

    def summary(self) -> dict:
        with self.sessions() as session:
            eligible = ApplicationRecord.application_type == 'full'

            total, high, average, decided, approved = session.execute(
                select(
                    func.count(),
                    func.count().filter(ApplicationRecord.risk_class == 'high'),
                    func.avg(ApplicationRecord.default_probability),
                    func.count(ApplicationRecord.is_preapproved),
                    func.count().filter(ApplicationRecord.is_preapproved.is_(True))
                ).where(eligible)
            ).one()

            recent = session.scalars(
                select(ApplicationRecord)
                .where(eligible)
                .order_by(
                    ApplicationRecord.created_at.desc(),
                    ApplicationRecord.id.desc()
                )
                .limit(100)
            ).all()

            return {
                'total': total,
                'high_risk': high,
                'low_risk': total - high,
                'average_probability': float(average or 0),
                'decided': decided,
                'approved': approved,
                'rejected': decided - approved,
                'applications': [
                    {
                        'id': row.id,
                        'created_at': row.created_at.isoformat() if row.created_at else None,
                        'age': row.age,
                        'monthly_income': row.monthly_income,
                        'debt_ratio': row.debt_ratio,
                        'revolving_utilization': row.revolving_utilization,
                        'threshold': row.threshold,
                        'probability': row.default_probability,
                        'risk_class': row.risk_class,
                        'is_preapproved': row.is_preapproved
                    }
                    for row in recent
                ]
            }