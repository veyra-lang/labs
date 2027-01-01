// The clock has a single optional presentation sink. Only committed
// steps notify it. A checkpoint restore always starts a silent epoch.
export const audioLink = Symbol('Veyra event audio')
