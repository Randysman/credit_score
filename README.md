# Credit Scoring

A machine learning service for estimating the probability of serious credit delinquency, built with **CatBoost**, **Scikit-learn**, **FastAPI**, and **Docker**.

## Features

- Credit risk prediction
- Preliminary scoring with partial input data
- Full scoring with complete borrower data
- Data preprocessing pipeline
- CatBoost classification model
- Probability calibration analysis
- Custom classification threshold
- FastAPI REST API
- Pydantic validation
- Protected internal model information endpoint
- Liveness and readiness checks
- Docker support

## Tech Stack

### Machine Learning

- Python
- Pandas
- NumPy
- Scikit-learn
- CatBoost
- XGBoost
- LightGBM
- Jupyter

### Backend

- FastAPI
- Pydantic
- Joblib
- Python Dotenv

### DevOps

- Docker
- Git

## Model

The final model is a tuned **CatBoostClassifier**.

Validation metrics:

- ROC-AUC: `0.8671`
- PR-AUC: `0.4072`
- Brier Score: `0.0485`
- Classification threshold: `0.175`

The model estimates the probability of serious credit delinquency and does not make a final lending decision.

## API

Available endpoints:

- `GET /` — payment calculator and a step-by-step assessment form
- `GET /dashboard` — portfolio overview
- `GET /dashboard/applications` — assessment register
- `GET /analytics` — portfolio statistics
- `GET /live`
- `GET /health`
- `POST /predict/quick` — short form, returns `needs_full_application` and completeness information
- `POST /predict` — full form, returns `preapproved` or `not_preapproved`
- `GET /internal/model-info` — model metadata (`X-API-Key` header)

The calculator computes equal monthly payments locally from the amount, term and
annual rate. The default rate is an editable example. These parameters stay in the
browser and do not enter the risk model.

The quick form requires age only. The full form requires all ten features.
The credit history step is specific to the demo. Users enter credit counts
and late payments manually. The service does not contact a credit bureau.
The form converts percentages into fractions, so 32% becomes `0.32` in JSON.
Blank optional fields are omitted. Confirming the form saves an assessment
for analysis. No loan is issued.

### Preliminary responses

The public endpoints return `status` and `is_preliminary`. Clients that previously
read `default_probability`, `threshold` or `risk_class` should switch to `status`.
The numeric score, threshold and risk class remain available to analysts through
the protected `/analytics` endpoint.

For the full form, the demo maps scores strictly below the configured model
threshold to `preapproved`. Scores at or above it map to `not_preapproved`.
The comparison uses the unrounded probability. This is a demonstration of the
classifier and does not approve any amount, term or rate.

## Analyst dashboard

Open [the portfolio overview](http://127.0.0.1:8000/dashboard) or
[the assessment register](http://127.0.0.1:8000/dashboard/applications) directly and sign
in with username `admin` and the password configured in `ANALYST_API_KEY`.
Both pages, their script, stylesheet and analytics API deny access when the key is unset.
The internal model key is separate.

Summary metrics cover all assessments. Filters, the histogram, group averages,
missing values and the table use the latest 100 assessments. Repeat submissions
count separately. The dashboard shows model predictions without repayment outcomes.
Type and risk filters carry over when switching between the two pages.

## Tests

With the API dependencies and `httpx` installed, run
`python -m unittest discover -s tests -v`. The tests use a mock model and
repository without starting the application lifespan or writing to the database.

Swagger documentation:

```text
http://127.0.0.1:8000/docs
```

## Installation
```bash
git clone https://github.com/Randysman/credit_score.git
cd credit_score

python -m venv venv
pip install -r requirements-api.txt
```
## Docker

Set `ANALYST_API_KEY` and `POSTGRES_PASSWORD` in `.env`. Compose starts the
API and PostgreSQL together.

```bash
docker compose up --build
```

Visit [the scoring form](http://127.0.0.1:8000/) or [the API docs](http://127.0.0.1:8000/docs).

## Author

**Danil**

GitHub: https://github.com/Randysman