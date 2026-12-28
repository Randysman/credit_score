from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

import joblib
import pandas as pd

from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    brier_score_loss
)

from catboost import CatBoostClassifier

from src.preprocessing import CreditPreprocessor, remove_reserved_values


RANDOM_STATE = 42
TARGET = 'SeriousDlqin2yrs'
FINAL_THRESHOLD = 0.175

BASE_DIR = Path(__file__).resolve().parent.parent

DATA_DIR = BASE_DIR / 'data'
EXPERIMENTS_DIR = BASE_DIR / 'experiments'


def save_experiment(pipeline, config: dict) -> Path:
    EXPERIMENTS_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    timestamp = datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')
    run_id = f'run_{timestamp}_{uuid4().hex[:8]}'
    destination = EXPERIMENTS_DIR / run_id

    with TemporaryDirectory(dir=EXPERIMENTS_DIR) as temp:
        staging = Path(temp) / run_id
        staging.mkdir()

        joblib.dump(
            pipeline,
            staging / 'credit_scoring_pipeline.joblib'
        )

        joblib.dump(
            {**config, 'model_version': run_id},
            staging / 'model_config.joblib'
        )

        staging.rename(destination)

    return destination


def main():
    df = pd.read_csv(
        DATA_DIR / 'train.csv',
        index_col='Id'
    )

    df = remove_reserved_values(df)

    X = df.drop(
        columns=TARGET
    )

    y = df[TARGET]

    X_train, X_valid, y_train, y_valid = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=RANDOM_STATE,
        stratify=y
    )

    catboost_model = CatBoostClassifier(
        random_strength=2.0,
        learning_rate=0.02,
        l2_leaf_reg=5.0,
        iterations=500,
        depth=6,
        bagging_temperature=1.0,
        loss_function='Logloss',
        monotone_constraints={
            'NumberOfTime30-59DaysPastDueNotWorse': 1,
            'NumberOfTime60-89DaysPastDueNotWorse': 1,
            'NumberOfTimes90DaysLate': 1
        },
        random_seed=RANDOM_STATE,
        verbose=False,
        allow_writing_files=False
    )

    final_pipeline = Pipeline([
        (
            'preprocessor',
            CreditPreprocessor()
        ),
        (
            'model',
            catboost_model
        )
    ])

    final_pipeline.fit(
        X_train,
        y_train
    )

    valid_proba = final_pipeline.predict_proba(
        X_valid
    )[:, 1]

    roc_auc = roc_auc_score(
        y_valid,
        valid_proba
    )

    pr_auc = average_precision_score(
        y_valid,
        valid_proba
    )

    brier = brier_score_loss(
        y_valid,
        valid_proba
    )

    print(f'ROC-AUC: {roc_auc:.4f}')
    print(f'Average Precision: {pr_auc:.4f}')
    print(f'Brier Score: {brier:.4f}')

    model_config = {
        'model_name': 'credit_scoring_catboost',
        'model_type': 'CatBoostClassifier',
        'threshold': FINAL_THRESHOLD,
        'target': TARGET,
        'positive_class': 1,
        'metrics': {
            'roc_auc': float(roc_auc),
            'pr_auc': float(pr_auc),
            'brier_score': float(brier)
        }
    }

    output_dir = save_experiment(
        final_pipeline,
        model_config
    )

    print(f'Experiment saved to {output_dir}')


if __name__ == '__main__':
    main()