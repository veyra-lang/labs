// Only retry the same delivery. Race identity remains the server's proof,
// computed from the verified command prefix. A new client ID cannot earn a
// second reward. This local receipt list is never part of a cloud career.
export const CLAIMS = 60
export const claimId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
export const mapClaims = list =>
  Array.isArray(list)
    ? list
        .slice(0, CLAIMS)
        .filter(key => typeof key === 'string' && /^\d{4,13}:[a-f0-9]{32}$/.test(key))
    : []
