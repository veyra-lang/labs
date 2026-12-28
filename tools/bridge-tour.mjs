// The same uninstrumented browser runner as the complete gallery game tour.
process.argv.splice(2, 0, 'bridge')
await import('./game-tour.mjs')
