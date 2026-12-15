import logging

import numpy as np
import pandas as pd


logger = logging.getLogger(__name__)


RAW_FEATURES = [
    'RevolvingUtilizationOfUnsecuredLines',
    'age',
    'NumberOfTime30-59DaysPastDueNotWorse',
    'DebtRatio',
    'MonthlyIncome',
    'NumberOfOpenCreditLinesAndLoans',
    'NumberOfTimes90DaysLate',
    'NumberRealEstateLoansOrLines',
    'NumberOfTime60-89DaysPastDueNotWorse',
    'NumberOfDependents'
]


class InvalidRiskScoreError(ValueError):
    """The model failed to produce a valid risk score."""


class CreditScoringService:
    def __init__(
        self,
        model,
        model_config: dict,
        usd_rub_rate: str | float | None
    ):
        self.model = model
        self.model_config = model_config

        try:
            self.usd_rub_rate = float(usd_rub_rate)

        except (TypeError, ValueError, OverflowError) as error:
            raise ValueError(
                'Invalid USD/RUB exchange rate'
            ) from error

        if (
            not np.isfinite(self.usd_rub_rate)
            or self.usd_rub_rate <= 0
        ):
            raise ValueError(
                'Exchange rate must be finite and positive'
            )

        self.threshold = float(
            model_config['threshold']
        )

        self.positive_class = model_config['positive_class']

        if not 0 < self.threshold < 1:
            raise ValueError(
                'Risk threshold must be between 0 and 1'
            )

        if not callable(
            getattr(self.model, 'predict_proba', None)
        ):
            raise ValueError(
                'Model does not support probability prediction'
            )

        self.classes = np.asarray(
            self.model.classes_
        )

        if (
            self.classes.shape != (2,)
            or set(self.classes.tolist()) != {0, 1}
        ):
            raise ValueError(
                'Expected binary classification with classes 0 and 1'
            )

        if self.positive_class != 1:
            raise ValueError(
                'Positive class must represent default (class 1)'
            )

        self.positive_class_index = int(
            np.flatnonzero(
                self.classes == self.positive_class
            )[0]
        )

    def prepare_input(
        self,
        data: dict
    ) -> pd.DataFrame:
        missing_features = [
            feature
            for feature in RAW_FEATURES
            if feature not in data or data[feature] is None
        ]

        if missing_features:
            raise InvalidRiskScoreError(
                f'Missing required features: {missing_features}'
            )

        model_data = data.copy()

        income_usd = (
            model_data['MonthlyIncome'] / self.usd_rub_rate
        )

        if not np.isfinite(income_usd) or income_usd < 0:
            raise InvalidRiskScoreError(
                'Invalid converted monthly income'
            )

        model_data['MonthlyIncome'] = income_usd

        return pd.DataFrame(
            [model_data],
            columns=RAW_FEATURES
        )

    def predict_risk(
        self,
        data: dict
    ) -> dict:
        dataframe = self.prepare_input(
            data
        )

        try:
            probabilities = np.asarray(
                self.model.predict_proba(dataframe),
                dtype=float
            )

        except Exception as error:
            logger.exception(
                'Credit scoring inference failed'
            )

            raise InvalidRiskScoreError(
                'Model inference failed'
            ) from error

        if probabilities.shape != (1, 2):
            raise InvalidRiskScoreError(
                'Unexpected probability output shape'
            )

        if not np.isfinite(probabilities).all():
            raise InvalidRiskScoreError(
                'Model returned non-finite probabilities'
            )

        if (
            (probabilities < 0).any()
            or (probabilities > 1).any()
        ):
            raise InvalidRiskScoreError(
                'Model returned probabilities outside [0, 1]'
            )

        if not np.isclose(
            probabilities[0].sum(),
            1.0,
            rtol=0,
            atol=1e-6
        ):
            raise InvalidRiskScoreError(
                'Model probabilities do not sum to 1'
            )

        probability = float(
            probabilities[0, self.positive_class_index]
        )

        risk_class = (
            'high'
            if probability >= self.threshold
            else 'low'
        )

        return {
            'default_probability': probability,
            'risk_class': risk_class,
            'threshold': self.threshold
        }

    def get_model_info(
        self
    ) -> dict:
        return self.model_config