import { serve } from '../../../packages/relay/lib/service.mjs'
let endpoint
self.onmessage = ({ data }) => {
  if (endpoint) return
  endpoint = serve(data.port, undefined, { format: data.format })
  self.postMessage('ready')
}
