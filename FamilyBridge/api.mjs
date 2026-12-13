import { Buffer } from 'node:buffer'

export async function handleRequest(request, verifyIdentity, transact) {
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  }
  const json = (body, status = 200) => Response.json(body, { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404)

  try {
    const token = /^Bearer ([^ ]+)$/.exec(request.headers.get('Authorization') || '')?.[1]
    const uid = await verifyIdentity(token)
    if (!uid) return json({ error: 'Please sign in again.' }, 401)

    const chunks = []
    let size = 0
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength
      if (size > 1000000) return json({ error: 'Request too large.' }, 413)
      chunks.push(chunk)
    }
    let data
    try {
      data = JSON.parse(Buffer.concat(chunks))
    } catch {
      return json({ error: 'Invalid input.' }, 400)
    }
    return json(await transact(uid, data))
  } catch (error) {
    if (error.code === '23505') return json({ error: 'This account already belongs to a circle.' }, 409)
    if (error.code === 'FB001') return json({ error: 'Invitation expired or already used.' }, 410)
    if (error.status >= 400 && error.status < 500) return json({ error: error.message }, error.status)
    console.error('FamilyBridge API failure', error.code || error.name)
    return json({ error: 'Could not reach your care circle. Please retry.' }, 503)
  }
}
