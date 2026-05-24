# Phase 4: Frontend Dashboard

## Goal
Build the React dashboard page with react-grid-layout, widget shell, widget picker, and all 4 widget visualizations.

## Steps

### 4.1 Feature Structure
**Directory:** `frontend/src/features/dashboard/`

```
dashboard/
  types.ts              # Frontend-only types (references shared)
  widgetRegistry.ts     # Maps WidgetType → React component
  hooks/
    useDashboard.ts     # Fetch/save dashboard CRUD operations
    useWidgetData.ts    # Batch-fetch widget data
  components/
    DashboardPage.tsx   # Main page component
    DashboardGrid.tsx   # react-grid-layout wrapper
    WidgetShell.tsx     # Card wrapper (title, loading, error, actions)
    WidgetPicker.tsx    # Drawer to add widgets from catalog
    WidgetConfigPanel.tsx # Side panel to edit selected widget
    widgets/
      MetricCardWidget.tsx
      DonutChartWidget.tsx
      BarChartWidget.tsx
      TableWidget.tsx
```

### 4.2 Types
**File:** `frontend/src/features/dashboard/types.ts`

Re-export from shared package if possible, otherwise re-declare locally:

```ts
// Shared types re-export
export type { Dashboard, DashboardWidget, DashboardWidgetConfig, DashboardLayoutItem,
  MetricKey, WidgetType, WidgetData, MetricCardData, DonutChartData,
  BarChartData, TableData, ChartSegment } from '@/types/dashboard';
```

If the shared package isn't wired for frontend use yet, copy the type definitions locally. Add a `// TODO: wire shared package` comment.

### 4.3 API Client Hooks
**File:** `frontend/src/features/dashboard/hooks/useDashboard.ts`

```ts
// GET /api/v1/dashboard
async function fetchDashboard(): Promise<Dashboard>

// PUT /api/v1/dashboard
async function saveDashboard(data: PutDashboardRequest): Promise<Dashboard>

// POST /api/v1/dashboard/widgets/data
async function fetchWidgetData(widgets: WidgetDataRequest[]): Promise<GetWidgetDataResponse>

// GET /api/v1/dashboard/widget-catalog
async function fetchWidgetCatalog(): Promise<WidgetCatalog>

// POST /api/v1/dashboard/reset
async function resetDashboard(): Promise<Dashboard>
```

All calls use the existing `apiClient` pattern (bearer token already set by `UserProvider`).

**File:** `frontend/src/features/dashboard/hooks/useWidgetData.ts`

A hook that:
- Takes an array of widget configs
- Calls `fetchWidgetData` via `useSWR` with key derived from widget configs
- Returns `data`, `error`, `isLoading`
- Handles partial results — individual widget errors don't block others

### 4.4 Widget Registry
**File:** `frontend/src/features/dashboard/widgetRegistry.ts`

```ts
import MetricCardWidget from './components/widgets/MetricCardWidget';
import DonutChartWidget from './components/widgets/DonutChartWidget';
import BarChartWidget from './components/widgets/BarChartWidget';
import TableWidget from './components/widgets/TableWidget';

export const widgetRegistry = {
  metric_card: MetricCardWidget,
  donut_chart: DonutChartWidget,
  bar_chart: BarChartWidget,
  table: TableWidget,
};
```

### 4.5 DashboardPage
**File:** `frontend/src/features/dashboard/components/DashboardPage.tsx`

- `'use client'` directive
- State: `dashboard`, `editMode`, `selectedWidgetId`, `isDrawerOpen`, `isConfigPanelOpen`
- Fetches dashboard on mount via `useDashboard`
- Two buttons in top-right: **Edit** (toggles editMode) and **Add Widget** (opens `WidgetPicker` drawer)
- Renders `<DashboardGrid>` when dashboard is loaded

### 4.6 DashboardGrid
**File:** `frontend/src/features/dashboard/components/DashboardGrid.tsx`

Uses `react-grid-layout` (install if not present: `npm install react-grid-layout`):

```tsx
import { Responsive, WidthProvider } from 'react-grid-layout';
const ResponsiveGridLayout = WidthProvider(Responsive);

<ResponsiveGridLayout
  layouts={{ lg: layout }}
  cols={{ lg: 12, md: 10, sm: 6 }}
  rowHeight={80}
  isDraggable={editMode}
  isResizable={editMode}
  onLayoutChange={handleLayoutChange}
  draggableHandle=".drag-handle"
>
  {widgets.filter(w => w.enabled).map(widget => (
    <div key={widget.id}>
      <WidgetShell
        widget={widget}
        editMode={editMode}
        onSelect={() => openConfigPanel(widget)}
        onRemove={() => removeWidget(widget.id)}
      >
        <ResolvedWidget widget={widget} />
      </WidgetShell>
    </div>
  ))}
</ResponsiveGridLayout>
```

**`handleLayoutChange`**: When `editMode=true`, update local layout state. When user clicks **Save**, call `saveDashboard` with new layout.

### 4.7 WidgetShell
**File:** `frontend/src/features/dashboard/components/WidgetShell.tsx`

A `Card` (shadcn/ui) wrapper:
- Header: title (editable in config panel), drag handle (`.drag-handle`), edit icon button, delete icon button
- Body: children slot (the actual widget component)
- Loading state: `<Skeleton>` overlay
- Error state: error message with retry button
- Passes `editMode` to hide/show drag handle and action buttons

### 4.8 WidgetPicker
**File:** `frontend/src/features/dashboard/components/WidgetPicker.tsx`

- Drawer (shadcn/ui `Sheet` or `Dialog`)
- Fetches widget catalog on open
- Groups widgets by category
- Each widget card shows: title, type icon, default size
- Clicking "Add" inserts widget with default layout (find next available `y` slot)
- Closes drawer after adding

### 4.9 WidgetConfigPanel
**File:** `frontend/src/features/dashboard/components/WidgetConfigPanel.tsx`

- Side sheet / panel
- Shows when a widget is selected
- Allows editing: title, project filter, module filter, tag filter
- "Remove Widget" button at bottom
- "Save" commits changes

### 4.10 Individual Widgets

**`MetricCardWidget.tsx`** — Reads `MetricCardData`:
- Large number display (use existing typography tokens)
- Label below
- Trend indicator (up/down/flat arrow + percentage) in a small chip

**`DonutChartWidget.tsx`** — Reads `DonutChartData`:
- Use `Recharts` `PieChart` with `Pie` (innerRadius for donut)
- Legend below
- Tooltip on hover

**`BarChartWidget.tsx`** — Reads `BarChartData`:
- Use `Recharts` `BarChart`
- X-axis: labels, Y-axis: values
- Tooltip on hover

**`TableWidget.tsx`** — Reads `TableData`:
- shadcn/ui `Table`
- Render columns and rows dynamically
- No pagination for v1 (simple table)

### 4.11 Dashboard Route
**File:** `frontend/src/app/dashboard/page.tsx`

Create the route:
```ts
import DashboardPage from '@/features/dashboard/components/DashboardPage';

export default function Page() {
  return <DashboardPage />;
}
```

Add to sidebar navigation if a nav config exists. Otherwise it lives at `/dashboard` without a nav link (noted for later integration).

## Third-Party Dependencies
Install: `npm install react-grid-layout @types/react-grid-layout`

## Verification
- [ ] `npm run typecheck` passes
- [ ] Dashboard page renders 7 default widgets
- [ ] Edit mode enables drag and resize
- [ ] Add Widget opens picker with all 7 widgets
- [ ] Rename widget updates its title
- [ ] Save persists layout changes
- [ ] Refresh shows saved layout (not reset to default)
- [ ] One widget error shows error state, others render normally