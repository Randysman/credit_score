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
)
from app.schemas import (
    CreditApplication,
    ModelInfoResponse,
    PredictionResponse,
    QuickCreditApplication,
    QuickPredictionResponse
)
from app.security import verify_internal_api_key
from app.service import (
    RAW_FEATURES,
    CreditScoringService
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
            model_config=model_config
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
    '/predict/quick',
    response_model=QuickPredictionResponse,
    summary='Check completeness of the short application'
)
def predict_quick(
    application: QuickCreditApplication,
    request: Request
) -> QuickPredictionResponse:
    data = application.model_dump(
        by_alias=True,
        exclude_none=True
    )

    service = (
        request.app.state.scoring_service
    )

    prediction = service.predict_risk(
        data
    )
    request.app.state.repository.save(data, prediction, 'quick')

    missing_features = (
        service.get_missing_features(
            data
        )
    )

    return QuickPredictionResponse(
        provided_features=(
            len(RAW_FEATURES)
            - len(missing_features)
        ),
        total_features=len(
            RAW_FEATURES
        ),
        missing_features=missing_features
    )


@app.post(
    '/predict',
    response_model=PredictionResponse,
    summary='Preliminary assessment of the full application'
)
def predict(
    application: CreditApplication,
    request: Request
) -> PredictionResponse:
    data = application.model_dump(
        by_alias=True
    )

    service = (
        request.app.state.scoring_service
    )

    prediction = service.predict_risk(
        data
    )
    request.app.state.repository.save(data, prediction, 'full')

    return PredictionResponse(
        status='preapproved' if prediction['risk_class'] == 'low' else 'not_preapproved'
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
