// Stock is step zero. Keep the stored level in all workshop and driver views.
export const engineLabel = (name, stage) => name + (stage ? ' +' + stage : ' · Stock')
