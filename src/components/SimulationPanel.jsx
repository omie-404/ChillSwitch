import { destinations } from '../data/destinations'

function formatSimulationTime(value) {
  if (!value) {
    return 'Clock starts when you use a control'
  }

  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function SimulationPanel({
  state,
  selected,
  status,
  error,
  onAction,
}) {
  const isBusy = status === 'loading'
  const rushIsActive = state?.activeScenario === 'Rush'
  const fogIsActive = state?.activeScenario === 'Fog'
  const rushDestination = destinations.find(
    (destination) => destination.id === state?.rushDestinationId,
  )
  let scenarioLabel = 'No scenario active'

  if (rushIsActive) {
    scenarioLabel = `Rush active at ${rushDestination?.name ?? 'a destination'}`
  } else if (fogIsActive) {
    scenarioLabel = 'Fog active · park rankings are adjusted'
  }

  return (
    <section
      aria-label="Simulation controls"
      className="space-y-3 border-t border-[#edf0eb] pt-4"
    >
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
          Demo controls
        </p>
        <h3 className="mt-1 text-sm font-semibold text-[#18332e]">
          Simulated conditions
        </h3>
        <p className="mt-1 text-xs leading-5 text-[#758078]">
          These controls change the shared demo state, not real visitor
          conditions.
        </p>
      </div>

      <div className="rounded-xl bg-[#f8faf6] px-3 py-3">
        <p className="text-xs font-medium text-[#526158]">
          Simulated time
        </p>
        <p className="mt-1 text-sm font-semibold text-[#18332e]">
          {formatSimulationTime(state?.virtualTime)}
        </p>
        <p className="mt-1 text-xs text-[#758078]">
          {scenarioLabel}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onAction('advance')}
          disabled={isBusy}
          className="rounded-xl border border-[#dfe6dc] bg-white px-3 py-2.5 text-xs font-semibold text-[#18332e] transition hover:bg-[#f5f7f2] disabled:cursor-wait disabled:opacity-60"
        >
          Accelerate +1 hour
        </button>
        <button
          type="button"
          onClick={() => onAction('reset')}
          disabled={isBusy}
          className="rounded-xl border border-[#dfe6dc] bg-white px-3 py-2.5 text-xs font-semibold text-[#18332e] transition hover:bg-[#f5f7f2] disabled:cursor-wait disabled:opacity-60"
        >
          Reset demo
        </button>
        <button
          type="button"
          onClick={() => onAction('rush')}
          disabled={isBusy || !selected}
          className="rounded-xl bg-[#163d38] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#24534b] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {rushIsActive ? 'Move Rush to selected place' : 'Rush selected place'}
        </button>
        <button
          type="button"
          onClick={() => onAction('fog')}
          disabled={isBusy}
          className="rounded-xl border border-[#dfe6dc] bg-white px-3 py-2.5 text-xs font-semibold text-[#18332e] transition hover:bg-[#f5f7f2] disabled:cursor-wait disabled:opacity-60"
        >
          {fogIsActive ? 'Fog is active' : 'Turn on Fog'}
        </button>
      </div>

      {!selected && (
        <p className="text-xs leading-5 text-[#758078]">
          Select a place on the map before using Rush.
        </p>
      )}

      {status === 'loading' && (
        <p role="status" className="text-xs text-[#526158]">
          Updating simulated state…
        </p>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="rounded-xl border border-[#f0d7cf] bg-[#fff7f4] px-3 py-3 text-xs leading-5 text-[#8b3b2c]"
        >
          {error}
        </div>
      )}

      {status === 'success' && (
        <p role="status" className="text-xs text-[#36745f]">
          Simulation updated.
        </p>
      )}
    </section>
  )
}

export default SimulationPanel
