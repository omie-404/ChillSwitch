import { getWeatherCondition } from '../engine/weather.js'

const travelIntents = [
  { value: '', label: 'Any kind of visit' },
  { value: 'peaceful', label: 'Peaceful' },
  { value: 'historical', label: 'Historical' },
  { value: 'shopping', label: 'Shopping' },
  { value: 'evening', label: 'Evening' },
]

function getStatusLabel(status) {
  if (status === 'go_now') {
    return 'Open at estimated arrival'
  }

  if (status === 'go_later') {
    return 'Go later'
  }

  return null
}

function formatDelhiTime(value) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function RecommendationPanel({
  origin,
  intent,
  status,
  recommendations,
  weatherExclusions,
  dataNote,
  error,
  onIntentChange,
  onRefresh,
  onSelect,
}) {
  return (
    <section
      aria-label="Alternative destination recommendations"
      className="space-y-4 border-t border-[#edf0eb] pt-4"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
              Alternative ideas
            </p>
            <h3 className="mt-1 text-sm font-semibold text-[#18332e]">
              Places to consider
            </h3>
          </div>
          {origin && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={status === 'loading'}
              className="text-xs font-semibold text-[#478174] underline underline-offset-2 disabled:cursor-wait disabled:opacity-60"
            >
              {status === 'loading' ? 'Updating…' : 'Refresh'}
            </button>
          )}
        </div>

        <p id="recommendation-intent-label" className="mt-3 block text-xs font-medium text-[#55675f]">
          What kind of visit sounds good?
        </p>
        <div id="recommendation-intent" role="group" aria-labelledby="recommendation-intent-label" className="visit-type-options">
          {travelIntents.map((option) => (
            <button
              key={option.value || 'any'}
              type="button"
              aria-pressed={intent === option.value}
              onClick={() => onIntentChange(option.value)}
              className={`visit-type-chip${intent === option.value ? ' visit-type-chip--selected' : ''}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {!origin && (
        <p className="rounded-xl bg-[#f8faf6] px-3 py-3 text-xs leading-5 text-[#758078]">
          Choose a starting point to see alternatives with estimated travel
          times.
        </p>
      )}

      {origin && status === 'loading' && (
        <p role="status" className="text-sm text-[#526158]">
          Finding suitable alternatives…
        </p>
      )}

      {origin && status === 'error' && (
        <div
          role="alert"
          className="rounded-xl border border-[#f0d7cf] bg-[#fff7f4] px-3 py-3 text-xs leading-5 text-[#8b3b2c]"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="mt-2 font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      {origin && status === 'success' && recommendations.length === 0 && (
        <p className="rounded-xl bg-[#f8faf6] px-3 py-3 text-xs leading-5 text-[#758078]">
          No suitable alternatives matched this selection. Try another visit
          type or choose a different place on the map.
        </p>
      )}

      {origin && status === 'success' && recommendations.length > 0 && (
        <ol className="space-y-3">
          {recommendations.map((recommendation) => {
            const statusLabel = getStatusLabel(recommendation.status)

            return (
              <li
                key={recommendation.destination.id}
                className="rounded-2xl border border-[#e5e9e2] bg-white p-3.5"
              >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#75827a]">
                    Option {recommendation.rank}
                  </p>
                  <h4 className="mt-1 text-sm font-semibold text-[#18332e]">
                    {recommendation.destination.name}
                  </h4>
                </div>
                <span className="shrink-0 rounded-full bg-[#f2f5ef] px-2.5 py-1 text-xs font-semibold text-[#345d4f]">
                  Match {recommendation.score}/100
                </span>
              </div>

              <p className="mt-2 text-xs font-medium text-[#526158]">
                {statusLabel && <>{statusLabel} · </>}
                {recommendation.crowdScore}/100 estimated crowd on arrival
              </p>
              <p className="mt-1 text-xs text-[#758078]">
                About {recommendation.travelMinutes} min away · arrive around{' '}
                {formatDelhiTime(recommendation.arrivalTime)} Delhi time
              </p>

              <ul className="mt-2 space-y-1">
                {recommendation.reasons.map((reason) => (
                  <li
                    key={reason}
                    className="text-xs leading-5 text-[#526158]"
                  >
                    {reason}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => onSelect(recommendation.destination)}
                className="mt-3 w-full rounded-xl border border-[#dfe6dc] bg-[#f8faf6] px-3 py-2 text-xs font-semibold text-[#18332e] transition hover:bg-[#edf4ec]"
              >
                View route on map
              </button>
              </li>
            )
          })}
        </ol>
      )}

      {origin && status === 'success' && weatherExclusions.length > 0 && (
        <div className="rounded-xl border border-[#dbe5ed] bg-[#f4f8fb] px-3 py-3">
          <p className="text-xs font-semibold text-[#294a63]">
            Rain forecast at estimated arrival
          </p>
          <ul className="mt-1 space-y-1">
            {weatherExclusions.map((exclusion) => (
              <li
                key={exclusion.destinationId}
                className="text-xs leading-5 text-[#526b7c]"
              >
                {exclusion.name} excluded ·{' '}
                {getWeatherCondition(exclusion.weatherCode)} forecast ·{' '}
                {exclusion.precipitationProbability}% precipitation probability
              </li>
            ))}
          </ul>
        </div>
      )}

      {origin && status === 'success' && dataNote && (
        <p className="text-[11px] leading-5 text-[#758078]">
          {dataNote}
        </p>
      )}
    </section>
  )
}

export default RecommendationPanel
