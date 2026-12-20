from contextlib import asynccontextmanager
from pathlib import Path
import secrets

import joblib

from fastapi import (
    Depends,
    FastAPI,
    Request,
    Response,
    HTTPException,
    status
)
from fastapi.responses import FileResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from fastapi.staticfiles import StaticFiles

from app.config import (
    API_VERSION,
    MODEL_CONFIG_PATH,
    MODEL_PATH,
    DATABASE_URL,
    ANALYST_API_KEY,
    USD_RUB_RATE
)
from app.credit_policy import evaluate_affordability
from app.schemas import (
    CreditRequest,
    ModelInfoResponse,
    PredictionResponse
)
from app.security import verify_internal_api_key
from app.service import (
    CreditScoringService,
    InvalidRiskScoreError
)
from app.repository import ApplicationRepository


ANALYST_AUTH = HTTPBasic(
    auto_error=False
)
ANALYST_DIR = Path(__file__).parent / 'analyst'
PRIVATE_HEADERS = {'Cache-Control': 'private, no-store'}


def verify_analyst(
    credentials: HTTPBasicCredentials | None = Depends(ANALYST_AUTH)
) -> None:
    if (
        not ANALYST_API_KEY
        or credentials is None
        or not secrets.compare_digest(credentials.username, 'admin')
        or not secrets.compare_digest(credentials.password, ANALYST_API_KEY)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail='Administrator authentication required',
            headers={
                'WWW-Authenticate': 'Basic'
            }
        )


@asynccontextmanager
async def lifespan(
    app: FastAPI
):
    if not MODEL_PATH.exists():
        raise RuntimeError(
            f'Model file not found: {MODEL_PATH}'
        )

    if not MODEL_CONFIG_PATH.exists():
        raise RuntimeError(
            f'Model config file not found: '
            f'{MODEL_CONFIG_PATH}'
        )

    try:
        model = joblib.load(
            MODEL_PATH
        )

        model_config = joblib.load(
            MODEL_CONFIG_PATH
        )

    except Exception as error:
        raise RuntimeError(
            'Failed to load model artifacts'
        ) from error

    required_config_keys = {
        'model_name',
        'model_version',
        'model_type',
        'threshold',
        'target',
        'positive_class',
        'metrics'
    }

    missing_keys = (
        required_config_keys
        - model_config.keys()
    )

    if missing_keys:
        raise RuntimeError(
            f'Model config is missing keys: '
            f'{sorted(missing_keys)}'
        )

    app.state.scoring_service = (
        CreditScoringService(
            model=model,
            model_config=model_config,
            usd_rub_rate=USD_RUB_RATE
        )
    )
    repository = ApplicationRepository(DATABASE_URL)
    repository.initialize()
    app.state.repository = repository

    yield

    app.state.scoring_service = None
    app.state.repository = None


app = FastAPI(
    title='Credit Scoring API',
    description=(
        'API for estimating the probability '
        'of serious credit delinquency.'
    ),
    version=API_VERSION,
    lifespan=lifespan
)

app.mount('/static', StaticFiles(directory=Path(__file__).parent / 'static'), name='static')


@app.get('/', include_in_schema=False)
def root():
    return FileResponse(Path(__file__).parent / 'static' / 'index.html')


@app.get('/dashboard', include_in_schema=False, dependencies=[Depends(verify_analyst)])
@app.get('/dashboard/applications', include_in_schema=False, dependencies=[Depends(verify_analyst)])
def dashboard():
    return FileResponse(ANALYST_DIR / 'dashboard.html', headers=PRIVATE_HEADERS)


@app.get('/dashboard.css', include_in_schema=False, dependencies=[Depends(verify_analyst)])
def dashboard_styles():
    return FileResponse(ANALYST_DIR / 'dashboard.css', headers=PRIVATE_HEADERS)


@app.get('/dashboard.js', include_in_schema=False, dependencies=[Depends(verify_analyst)])
def dashboard_script():
    return FileResponse(ANALYST_DIR / 'dashboard.js', headers=PRIVATE_HEADERS)


@app.get('/analytics')
def analytics(
    request: Request,
    response: Response,
    _: None = Depends(verify_analyst)
):
    response.headers.update(PRIVATE_HEADERS)
    return request.app.state.repository.summary()


@app.get(
    '/live',
    summary='Liveness check'
)
def live() -> dict:
    return {
        'status': 'alive'
    }


@app.get(
    '/health',
    summary='Health check'
)
def health(
    request: Request
) -> dict:
    service = getattr(
        request.app.state,
        'scoring_service',
        None
    )

    if service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail='Scoring service is not ready'
        )

    return {
        'status': 'ready'
    }


@app.post(
    '/predict',
    response_model=PredictionResponse,
    summary='Preliminary assessment of a credit application'
)
def predict(
    application: CreditRequest,
    request: Request
) -> PredictionResponse:

    data = application.model_dump(
        by_alias=True,
        exclude={'loan'}
    )

    service = request.app.state.scoring_service

    affordability = evaluate_affordability(
        monthly_income=application.MonthlyIncome,
        debt_ratio=application.DebtRatio,
        loan=application.loan
    )

    try:
        prediction = service.predict_risk(data)

    except InvalidRiskScoreError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail='Credit assessment is temporarily unavailable'
        ) from error

    is_preapproved = (
        prediction['risk_class'] == 'low'
        and affordability['is_affordable']
    )

    request.app.state.repository.save(
        data,
        prediction,
        is_preapproved
    )

    return PredictionResponse(
        status=(
            'preapproved'
            if is_preapproved
            else 'not_preapproved'
        )
    )


@app.get(
    '/internal/model-info',
    response_model=ModelInfoResponse,
    dependencies=[
        Depends(
            verify_internal_api_key
        )
    ],
    summary='Model information'
)
def model_info(
    request: Request
) -> ModelInfoResponse:
    service = (
        request.app.state.scoring_service
    )

    info = service.get_model_info()

    return ModelInfoResponse(
        **info
    )
