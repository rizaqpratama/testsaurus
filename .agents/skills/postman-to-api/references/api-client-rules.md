# API Client & Model Creation Rules

Reference for creating API clients in NinjaVan QA projects using the `nv-common-base` framework.

## Project Structure

```text
src/
├── clients/<domain>/
│   ├── __init__.py          # Exports client class
│   └── <client_name>_client.py
└── domains/<domain>/
    ├── __init__.py          # Re-exports all domain models
    ├── requests/
    │   ├── __init__.py
    │   └── <feature>_request.py
    └── responses/
        ├── __init__.py
        └── <feature>_response.py
```

## API Client Pattern

- Extend `NvBaseClient` from `nv-common-base`.
- Constructor takes `base_url` and `system_id`.
- URL pattern: `{base_url}/{system_id}{path}`.
- One method per endpoint, accept typed request, return typed response.
- Use `request.model_dump()` for JSON serialization.
- Call `raise_for_status()` to raise on HTTP errors.
- Wrap errors with context such as tracking ID and response payload.

```python
from nv.base.clients.nv_base_client import NvBaseClient

class SortClient(NvBaseClient):
    def __init__(self, base_url: str, system_id: str):
        super().__init__(base_url, system_id)

    def global_inbound_scan(self, request: GlobalInboundRequest) -> GlobalInboundResponse:
        path = "/sort/2.0/scans/inbounds/operator"
        response = self.post(path=path, data=request.model_dump())
        response.raise_for_status()
        return GlobalInboundResponse(**response.json())
```

## Bearer Token Auth

```python
client = SortClient(base_url=config.NV_API_BASE_URL, system_id=config.NV_SYSTEM_ID)
client.set_bearer_token(access_token)
```

## HTTP Methods (from `NvBaseClient`)

`get(path, params=None)`, `post(path, data=None)`, `put(path, data=None)`, `patch(path, data=None)`, `delete(path)`

## Request Model Rules

- Use `BaseModel` from Pydantic.
- Required fields: no default value.
- Optional fields: `Optional[T] = None`.
- Mutable defaults (list, dict, nested): use `Field(default_factory=...)`.

| Pattern                               | Usage                |
| ------------------------------------- | -------------------- |
| `Optional[T] = None`                | Nullable field       |
| `Field(default_factory=list)`       | Mutable list default |
| `Field(default_factory=dict)`       | Mutable dict default |
| `Field(default_factory=ModelClass)` | Nested model default |

```python
class Dimensions(BaseModel):
    width: Optional[float] = None
    height: Optional[float] = None
    length: Optional[float] = None
    weight: Optional[float] = None
    size: Optional[str] = None

class GlobalInboundRequest(BaseModel):
    scan: str
    inbound_type: str = "SORTING_HUB"
    inbounded_by: Optional[str] = None
    hub_id: int
    dimensions: Dimensions = Field(default_factory=Dimensions)
    tags: List[Any] = Field(default_factory=list)
```

## Response Model Rules

- Response models validate API responses.
- Use `model_validator(mode="after")` for cross-field validation.
- Validate enum-like values (status strings).
- Provide sensible defaults for optional fields.

```python
from pydantic import BaseModel, Field, model_validator

class WeightDifference(BaseModel):
    new_weight: float = 0.0
    old_weight: float = 0.0
    exceed_inbound_max_weight: bool = False
    inbound_weight_difference_threshold: float = 0.0

class GlobalInboundResponse(BaseModel):
    status: str
    sector: Optional[str] = None
    destination_hub: Optional[str] = None
    destination_hub_id: int = 0
    weight_difference: WeightDifference = Field(default_factory=WeightDifference)

    @model_validator(mode="after")
    def validate_status(self) -> "GlobalInboundResponse":
        if self.status != "SUCCESSFUL_INBOUND":
            raise ValueError(f"Expected status 'SUCCESSFUL_INBOUND', but got '{self.status}'")
        return self
```

## Client Fixture Pattern

```python
@pytest.fixture(scope="function", autouse=True)
def sort_client(nv_context: NvContext):
    config = nv_config.get_config()
    nv_auth_service: NvAuthService = nv_context.nv_auth_service
    operator_access_token = nv_auth_service.get_access_token(
        client_id=config.NV_QA_OPERATOR_CLIENT_ID,
        client_secret=config.NV_QA_OPERATOR_CLIENT_SECRET,
    )
    client = SortClient(base_url=config.NV_API_BASE_URL, system_id=config.NV_SYSTEM_ID)
    client.set_bearer_token(operator_access_token)
    nv_context.clients["sort_client"] = client
```

- `scope="function"` for per-test isolation.
- `autouse=True` to register automatically.
- Get OAuth token via `NvAuthService`.
- Register client in `nv_context.clients` dict.
- Access in steps: `sort_client = nv_context.clients["sort_client"]`.

## Config Sources (priority order)

1. YAML config files (recommended).
2. Environment variables.
3. Hardcoded defaults.

Standard config: NV_API_BASE_URL, `NV_SYSTEM_ID`, `NV_QA_OPERATOR_CLIENT_ID`, `NV_QA_OPERATOR_CLIENT_SECRET`

## BDD Step Pattern

- Use `parsers.cfparse()` for flexible parsing.
- Resolve datatable via `nv_context.resolve_datatable()`.
- Store response via `nv_context.set_test_data_value()`.

```python
from pytest_bdd import when, parsers
from nv.base.nv_context import NvContext

@when(parsers.cfparse("HUB - Operator global inbound scan:"))
def operator_global_inbound_scan(nv_context: NvContext, datatable: list[list[str]]):
    resolved_datatable = nv_context.resolve_datatable(datatable)
    request_json = parse_to_object(resolved_datatable).get("request_json")
    sort_client = nv_context.clients["sort_client"]
    request_data = json.loads(request_json) if isinstance(request_json, str) else request_json
    request = GlobalInboundRequest(**request_data)
    global_inbound_response = sort_client.global_inbound_scan(request=request)
    nv_context.set_test_data_value("global_inbound_response", global_inbound_response)
```

## Checklist for New API Client

- [ ] Create `clients/<name>_client.py` extending `NvBaseClient`.
- [ ] Create `domains/requests/<name>_request.py` with request models.
- [ ] Create `domains/responses/<name>_response.py` with response models.
- [ ] Update `domains/__init__.py` with re-exports.
- [ ] Create `fixture.py` with client fixture.
- [ ] Create `steps/<name>_steps.py` with BDD steps.
- [ ] Update root `__init__.py` if needed.
- [ ] Register fixture in `step_definitions.py`.
- [ ] Use `Field(default_factory=...)` for mutable defaults.
- [ ] Use `model_validator` for response validation.
- [ ] Register client in `nv_context.clients`.
