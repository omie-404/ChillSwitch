function App() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 sm:px-8">
      <header className="border-b border-slate-200 py-6 sm:py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          ChillSwitch
        </h1>
        <p className="mt-1 text-sm text-slate-600 sm:text-base">
          Smarter travel. Less crowd. Better experiences.
        </p>
      </header>

      <main className="grid flex-1 grid-cols-1 gap-5 py-6 min-[900px]:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)] sm:py-8">
        <section
          aria-label="Map placeholder"
          className="flex min-h-72 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500 sm:min-h-96"
        >
          Map preview will appear here
        </section>

        <aside
          aria-label="Destination inspector placeholder"
          className="flex min-h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500 sm:min-h-96"
        >
          Select a destination to see its details
        </aside>
      </main>

      <footer className="border-t border-slate-200 py-4 text-xs leading-relaxed text-slate-500">
        Crowd data is simulated. Baseline patterns from public sources. See README.
      </footer>
    </div>
  )
}

export default App
