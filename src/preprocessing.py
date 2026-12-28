import numpy as np
import pandas as pd

from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.impute import SimpleImputer


def remove_reserved_values(df: pd.DataFrame) -> pd.DataFrame:
    columns = [
        'NumberOfTime30-59DaysPastDueNotWorse',
        'NumberOfTime60-89DaysPastDueNotWorse',
        'NumberOfTimes90DaysLate'
    ]

    return df.loc[~df[columns].isin([96, 98]).any(axis=1)]


class CreditPreprocessor(BaseEstimator, TransformerMixin):
    def __init__(self):
        self.log_features = [
            'RevolvingUtilizationOfUnsecuredLines',
            'DebtRatio',
            'MonthlyIncome'
        ]

        self.output_features = [
            'RevolvingUtilizationOfUnsecuredLines_log',
            'age',
            'NumberOfTime30-59DaysPastDueNotWorse',
            'DebtRatio_log',
            'MonthlyIncome_log',
            'NumberOfOpenCreditLinesAndLoans',
            'NumberOfTimes90DaysLate',
            'NumberRealEstateLoansOrLines',
            'NumberOfTime60-89DaysPastDueNotWorse',
            'NumberOfDependents'
        ]

        self.imputer = SimpleImputer(
            strategy='median'
        )

    def fit(self, X, y=None):
        X = self._prepare_special_values(X)

        self.imputer.fit(X)

        return self

    def transform(self, X):
        X = self._prepare_special_values(X)

        transformed = self.imputer.transform(X)

        X = pd.DataFrame(
            transformed,
            columns=X.columns,
            index=X.index
        )

        for feature in self.log_features:
            X[f'{feature}_log'] = np.log1p(
                X[feature]
            )

        return X[self.output_features]

    def _prepare_special_values(self, X):
        X = X.copy()

        X.loc[
            X['age'] == 0,
            'age'
        ] = np.nan

        return X