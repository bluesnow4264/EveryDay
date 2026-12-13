import {url,publishableKey} from './auth/everyday.mjs'

export const contentSecurityPolicy="default-src 'self'; connect-src 'self' "+url+"; script-src 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

export function browserConfig(useEdge){
  const auth=JSON.stringify({url,publishableKey})
  const edge=JSON.stringify({url:url+'/functions/v1/familybridge',publishableKey})
  return 'const FAMILYBRIDGE_AUTH='+auth+';\n'+
    'const authClient=supabase.createClient(FAMILYBRIDGE_AUTH.url,FAMILYBRIDGE_AUTH.publishableKey,{auth:{storageKey:"familybridge-auth",flowType:"pkce"}});\n'+
    (useEdge?'const FAMILYBRIDGE_EDGE='+edge+';\n':'')
}
