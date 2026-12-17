function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#163d38] text-[#d9f3c5] shadow-sm shadow-[#163d38]/20"
    >
      <svg viewBox="0 0 24 24" className="size-6 fill-current">
        <path d="m12 2.5 2.55 6.95L21.5 12l-6.95 2.55L12 21.5l-2.55-6.95L2.5 12l6.95-2.55L12 2.5Z" />
        <circle cx="12" cy="12" r="1.65" className="fill-[#163d38]" />
      </svg>
    </span>
  )
}

function MapPlaceholder() {
  return (
    <section
      aria-label="Map placeholder"
      className="flex min-h-[360px] flex-col overflow-hidden rounded-[26px] border border-[#e5e9e2] bg-white shadow-[0_12px_36px_-28px_rgba(22,61,56,0.28)] sm:min-h-[440px]"
    >
      <div className="flex items-center justify-between border-b border-[#edf0eb] px-5 py-4 sm:px-7">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#75827a]">
            Explore
          </p>
          <h2 className="mt-1 text-base font-semibold tracking-tight text-[#18332e]">
            City map
          </h2>
        </div>
        <span className="rounded-full bg-[#f2f5ef] px-3 py-1.5 text-xs font-medium text-[#68756d]">
          Map preview
        </span>
      </div>

      <div className="flex flex-1 items-center justify-center bg-[#f8faf6] px-6 py-12 text-center">
        <div className="max-w-xs">
          <div className="mx-auto flex size-16 items-center justify-center rounded-[22px] bg-white text-[#35756a] shadow-[0_8px_24px_-16px_rgba(22,61,56,0.45)] ring-1 ring-[#e8eee6]">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-7 fill-none stroke-current"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z" />
              <circle cx="12" cy="9" r="2.25" />
            </svg>
          </div>
          <h3 className="mt-5 text-lg font-semibold tracking-tight text-[#18332e]">
            Your map is taking shape
          </h3>
          <p className="mt-2 text-sm leading-6 text-[#748078]">
            An interactive view of the city will appear here in a later phase.
          </p>
        </div>
      </div>
    </section>
  )
}

function InspectorPlaceholder() {
  return (
    <aside
      aria-label="Destination inspector placeholder"
      className="flex min-h-[300px] flex-col overflow-hidden rounded-[26px] border border-[#e5e9e2] bg-white shadow-[0_12px_36px_-28px_rgba(22,61,56,0.28)] sm:min-h-[440px]"
    >
      <div className="border-b border-[#edf0eb] px-5 py-4 sm:px-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#75827a]">
          Your itinerary
        </p>
        <h2 className="mt-1 text-base font-semibold tracking-tight text-[#18332e]">
          Destination details
        </h2>
      </div>

      <div className="flex flex-1 items-center justify-center px-6 py-10 text-center">
        <div className="max-w-xs">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#f2f5ef] text-[#668276]">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6 fill-none stroke-current"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3.5 14.6 9l5.9.9-4.25 4.2 1 5.9-5.25-2.8-5.25 2.8 1-5.9-4.25-4.2 5.9-.9L12 3.5Z" />
            </svg>
          </div>
          <h3 className="mt-5 text-base font-semibold tracking-tight text-[#18332e]">
            The details make the day
          </h3>
          <p className="mt-2 text-sm leading-6 text-[#748078]">
            Choose a destination to see its details here.
          </p>
        </div>
      </div>
    </aside>
  )
}

function App() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-5 sm:px-8 lg:px-12">
      <header className="flex items-center gap-3 border-b border-[#e5e9e2] py-5 sm:py-6">
        <BrandMark />
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.04em] text-[#163d38] sm:text-2xl">
            ChillSwitch
          </h1>
          <p className="mt-0.5 text-xs leading-5 text-[#6f7a72] sm:text-sm">
            Smarter travel. Less crowd. Better experiences.
          </p>
        </div>
      </header>

      <main className="flex-1 py-8 sm:py-11">
        <div className="mb-6 max-w-2xl sm:mb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#478174]">
            Travel at your own pace
          </p>
          <h2 className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.045em] text-[#18332e] sm:text-3xl">
            Make room for a better day.
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)] sm:gap-6">
          <MapPlaceholder />
          <InspectorPlaceholder />
        </div>
      </main>

      <footer className="border-t border-[#e5e9e2] py-4 text-[11px] leading-relaxed text-[#758078] sm:text-xs">
        Crowd data is simulated. Baseline patterns from public sources. See README.
      </footer>
    </div>
  )
}

export default App
