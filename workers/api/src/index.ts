import { sendInvitationEmail } from "./invitation-email";
import { cleanupQueuedPersonPhotoObjects, handlePersonPhoto } from "./person-photos";
import { effectiveFamilyReadAccess, handleFamilyBridgeRoute } from "./family-bridges";

export interface Env {
  APP_ENV: string;
  ALLOWED_ORIGINS?: string;
  DB: D1Database;
  PERSON_PHOTOS?: R2Bucket;
  DEV_API_TOKEN?: string;
  GOOGLE_CLIENT_ID?: string;
  BETA_ALLOWED_EMAILS?: string;
  INITIAL_OWNER_EMAIL?: string;
  SUPER_ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  INVITATION_FROM_EMAIL?: string;
  PUBLIC_APP_URL?: string;
}

type JsonObject = Record<string, unknown>;
const json = (data: unknown, init: ResponseInit = {}) => Response.json(data, { ...init, headers: {
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
  "x-content-type-options": "nosniff", ...init.headers,
}});
const fail = (status: number, code: string, message: string) => json({ error: { code, message } }, { status });
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
function reportOperationalError(method: string, route: "health" | "api"): string {
  const requestId = id();
  // Keep logs useful for correlation while excluding exception text, URLs, headers and bodies.
  console.error(JSON.stringify({ event: "api_request_failed", requestId, method, route }));
  return requestId;
}
const isObject = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
async function body(request: Request): Promise<JsonObject | null> {
  if (Number(request.headers.get("content-length") ?? 0) > 65536) return null;
  try { const value: unknown = await request.json(); return isObject(value) ? value : null; }
  catch { return null; }
}

async function countPendingPersonPhotoCleanup(db: D1Database, prefix: string): Promise<number> {
  const result = await db.prepare("SELECT COUNT(*) AS count FROM person_photo_cleanup WHERE substr(object_key,1,length(?))=?")
    .bind(prefix,prefix).first<{count:number}>();
  return result?.count ?? 0;
}

export const AUDIT_LOG_RETENTION_DAYS = 90;
export async function pruneExpiredAuditLogs(db: D1Database, at = new Date()): Promise<number> {
  const cutoff = new Date(at.getTime() - AUDIT_LOG_RETENTION_DAYS * 86400000).toISOString();
  const result = await db.prepare("DELETE FROM audit_logs WHERE created_at < ?").bind(cutoff).run();
  return result.meta?.changes ?? 0;
}
const SESSION_COOKIE = "vansvriksh_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
let googleJwksCache: {keys: JsonWebKey[]; expiresAt: number} | null = null;
function base64UrlBytes(value: string): Uint8Array {
  const padded=value.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((value.length+3)%4);
  const binary=atob(padded);return Uint8Array.from(binary,ch=>ch.charCodeAt(0));
}
function base64Url(value: Uint8Array): string {
  let binary="";for(const byte of value)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
}
async function sha256(value: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
}
async function enforceRateLimit(request:Request,db:D1Database,scope:string,limit:number,windowMs:number,keySuffix=""):Promise<Response|null>{
  const timestamp=Date.now(),windowStart=Math.floor(timestamp/windowMs)*windowMs;
  const address=request.headers.get("CF-Connecting-IP")?.trim()||"unknown";
  const keyHash=await sha256(`${scope}:${address}:${keySuffix}:${windowStart}`);
  const result=await db.prepare(`INSERT INTO api_rate_limits(scope,key_hash,window_started_at,request_count) VALUES(?,?,?,1)
    ON CONFLICT(scope,key_hash) DO UPDATE SET request_count=api_rate_limits.request_count+1 RETURNING request_count`)
    .bind(scope,keyHash,windowStart).first<{request_count:number}>();
  await db.prepare("DELETE FROM api_rate_limits WHERE scope=? AND window_started_at<?").bind(scope,windowStart-windowMs*2).run();
  if(!result)return fail(503,"rate_limit_unavailable","Request security checks are temporarily unavailable.");
  if(result.request_count>limit){
    const retryAfter=Math.max(1,Math.ceil((windowStart+windowMs-timestamp)/1000));
    return json({error:{code:"rate_limited",message:"Too many requests. Please try again later."}},{status:429,headers:{"retry-after":String(retryAfter)}});
  }
  return null;
}
function cookieValue(request: Request,name: string): string | null {
  const cookie=request.headers.get("Cookie")||"";
  for(const part of cookie.split(";")){const [key,...rest]=part.trim().split("=");if(key===name)return rest.join("=")||"";}
  return null;
}
async function verifyGoogleCredential(credential: string, clientId: string): Promise<{sub:string;email:string;name:string;picture:string|null}|null> {
  try {
    const parts=credential.split(".");if(parts.length!==3)return null;
    const header=JSON.parse(new TextDecoder().decode(base64UrlBytes(parts[0]))) as {alg?:string;kid?:string};
    const claims=JSON.parse(new TextDecoder().decode(base64UrlBytes(parts[1]))) as {iss?:string;aud?:string;exp?:number;sub?:string;email?:string;email_verified?:boolean;name?:string;picture?:string};
    if(header.alg!=="RS256"||!header.kid||!claims.sub||claims.aud!==clientId||
      !["accounts.google.com","https://accounts.google.com"].includes(claims.iss||"")||
      !claims.exp||claims.exp<=Math.floor(Date.now()/1000)||!claims.email||claims.email_verified!==true)return null;
    if(!googleJwksCache||googleJwksCache.expiresAt<Date.now()){
      const response=await fetch("https://www.googleapis.com/oauth2/v3/certs",{headers:{"Accept":"application/json"}});
      if(!response.ok)return null;
      const data=await response.json() as {keys:JsonWebKey[]};
      googleJwksCache={keys:data.keys,expiresAt:Date.now()+60*60*1000};
    }
    const jwk=googleJwksCache.keys.find(key=>(key as JsonWebKey & {kid?:string}).kid===header.kid);
    if(!jwk)return null;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    const valid=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,base64UrlBytes(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
    if(!valid)return null;
    return {sub:claims.sub,email:claims.email,name:claims.name||claims.email,picture:claims.picture||null};
  } catch { return null; }
}
async function currentSession(request: Request,db: D1Database): Promise<{id:string;email:string;displayName:string}|null> {
  const token=cookieValue(request,SESSION_COOKIE);if(!token)return null;
  const tokenHash=await sha256(token),t=now();
  const row=await db.prepare(`SELECT u.id,u.email,u.display_name,s.id AS session_id FROM auth_sessions s
    JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? LIMIT 1`).bind(tokenHash,t).first<{id:string;email:string;display_name:string;session_id:string}>();
  if(!row)return null;
  await db.prepare("UPDATE auth_sessions SET last_seen_at=? WHERE id=?").bind(t,row.session_id).run();
  return {id:row.id,email:row.email,displayName:row.display_name};
}
// Registration is open to any Google identity whose credential has been verified.
// Family data remains protected by family membership and route-level authorization.
export function isGoogleRegistrationAllowed(email: string): boolean {
  return !!email.trim();
}

async function authRoute(request: Request,env: Env,url: URL): Promise<Response|null> {
  if(url.pathname==="/v1/auth/google"&&request.method==="POST"){
    if(!env.GOOGLE_CLIENT_ID)return fail(503,"google_auth_not_configured","Google sign-in is not configured on the API.");
    const limited=await enforceRateLimit(request,env.DB,"google_sign_in",20,15*60*1000);
    if(limited)return limited;
    const input=await body(request),credential=typeof input?.credential==="string"?input.credential:"";
    if(!credential)return fail(400,"missing_credential","A Google identity credential is required.");
    const identity=await verifyGoogleCredential(credential,env.GOOGLE_CLIENT_ID);
    if(!identity)return fail(401,"invalid_google_credential","Google could not verify this sign-in. Please try again.");
    const timestamp=now();
    // Preserve the legacy owner identity for the configured first account; allow other verified Google identities to register independently.
    let user=await env.DB.prepare("SELECT id,email,display_name FROM users WHERE identity_provider='google' AND provider_subject=?")
      .bind(identity.sub).first<{id:string;email:string;display_name:string}>();
    if(!user){
      const emailOwner=await env.DB.prepare("SELECT id,identity_provider FROM users WHERE lower(email)=lower(?) LIMIT 1")
        .bind(identity.email).first<{id:string;identity_provider:string}>();
      if(emailOwner){
        if(emailOwner.id!=="dev-owner"||emailOwner.identity_provider!=="dev"||!env.INITIAL_OWNER_EMAIL||identity.email.toLowerCase()!==env.INITIAL_OWNER_EMAIL.toLowerCase()) return fail(409,"account_email_in_use","This email is already associated with another account identity. Contact platform support.");
        await env.DB.prepare("UPDATE users SET identity_provider='google',provider_subject=?,email=?,display_name=?,avatar_url=?,updated_at=? WHERE id='dev-owner' AND identity_provider='dev'")
          .bind(identity.sub,identity.email,identity.name,identity.picture,timestamp).run();
        user={id:"dev-owner",email:identity.email,display_name:identity.name};
      }else{
        if (!isGoogleRegistrationAllowed(identity.email)) {
          return fail(401, "invalid_google_identity", "A verified Google email address is required.");
        }
        const newUserId=id();
        await env.DB.prepare("INSERT INTO users(id,identity_provider,provider_subject,email,display_name,avatar_url,created_at,updated_at) VALUES(?,'google',?,?,?,?,?,?)")
          .bind(newUserId,identity.sub,identity.email,identity.name,identity.picture,timestamp,timestamp).run();
        user={id:newUserId,email:identity.email,display_name:identity.name};
      }
    }
    const superAdminEmail=env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    if(superAdminEmail&&identity.email.toLowerCase()===superAdminEmail){
      await env.DB.prepare("INSERT OR IGNORE INTO platform_super_admins(user_id,granted_by_user_id,granted_at,reason) VALUES(?,NULL,?,'Initial platform super administrator bootstrap')").bind(user.id,timestamp).run();
    }
    await env.DB.prepare("UPDATE users SET email=?,display_name=?,avatar_url=?,updated_at=? WHERE id=?")
      .bind(identity.email,identity.name,identity.picture,timestamp,user.id).run();
    const random=new Uint8Array(32);crypto.getRandomValues(random);const sessionToken=base64Url(random);
    const expiresAt=new Date(Date.now()+SESSION_TTL_SECONDS*1000).toISOString();
    await env.DB.prepare("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,?,?,?)")
      .bind(id(),user.id,await sha256(sessionToken),expiresAt,timestamp,timestamp).run();
    await ensureSampleAccess(env.DB,user.id);
    const response=json({data:{user:{id:user.id,email:user.email,displayName:user.display_name},expiresAt}});
    response.headers.append("Set-Cookie",SESSION_COOKIE+"="+sessionToken+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+SESSION_TTL_SECONDS);
    return response;
  }
  if(url.pathname==="/v1/auth/me"&&request.method==="GET"){
    const user=await currentSession(request,env.DB);
    return user?json({data:{user}}):fail(401,"not_authenticated","Please sign in to continue.");
  }
  if(url.pathname==="/v1/auth/logout"&&request.method==="POST"){
    const token=cookieValue(request,SESSION_COOKIE);
    if(token)await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256(token)).run();
    const response=json({data:{signedOut:true}});
    response.headers.append("Set-Cookie",SESSION_COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return response;
  }
  return null;
}
async function authorize(request: Request, env: Env): Promise<Response | null> {
  if(await currentSession(request,env.DB))return null;
  if (env.APP_ENV !== "development") return fail(401, "unauthorized", "Please sign in with Google.");
  if (!env.DEV_API_TOKEN) return fail(503, "dev_token_not_configured", "Configure the DEV_API_TOKEN Worker secret.");
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return safeEqual(token, env.DEV_API_TOKEN) ? null : fail(401, "unauthorized", "A valid sign-in session is required.");
}
async function ensureDevUser(db: D1Database) {
  const t = now();
  await db.prepare(`INSERT OR IGNORE INTO users(id,identity_provider,provider_subject,email,display_name,created_at,updated_at)
    VALUES('dev-owner','dev','dev-owner','dev-owner@vansvriksh.local','Development Owner',?,?)
    ON CONFLICT(identity_provider,provider_subject) DO UPDATE SET updated_at=excluded.updated_at`).bind(t,t).run();
}
async function isSuperAdmin(db:D1Database,userId:string):Promise<boolean>{
  const row=await db.prepare("SELECT 1 AS allowed FROM platform_super_admins WHERE user_id=?").bind(userId).first<{allowed:number}>();
  return !!row;
}
async function writePlatformAudit(db:D1Database,actorUserId:string,action:string,targetType:string,targetId:string|null,reason:string,metadata?:unknown){
  await db.prepare("INSERT INTO platform_audit_logs(id,actor_user_id,action,target_type,target_id,reason,metadata,created_at) VALUES(?,?,?,?,?,?,?,?)")
    .bind(id(),actorUserId,action,targetType,targetId,reason,metadata?JSON.stringify(metadata):null,now()).run();
}
async function roleFor(db: D1Database, familyId: string, userId: string) {
  const row = await db.prepare("SELECT role FROM family_members WHERE family_id=? AND user_id=?").bind(familyId,userId).first<{role:string}>();
  return row?.role ?? null;
}
async function canEditPersonAsClaimedRelative(db:D1Database,familyId:string,personId:string,userId:string):Promise<boolean>{
  const row=await db.prepare("SELECT 1 AS allowed FROM person_identity_links own JOIN persons target ON target.id=? AND target.family_id=own.family_id AND target.life_status='alive' WHERE own.family_id=? AND own.user_id=? AND (own.person_id=target.id OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=own.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=target.id) OR (r.to_person_id=own.person_id AND r.from_person_id=target.id)))) LIMIT 1").bind(personId,familyId,userId).first();
  return !!row;
}
async function sampleFamilyId(db:D1Database):Promise<string|null>{
  const row=await db.prepare("SELECT id FROM families WHERE is_sample=1 LIMIT 1").first<{id:string}>();
  return row?.id??null;
}
async function ensureSampleAccess(db:D1Database,userId:string):Promise<boolean>{
  const familyId=await sampleFamilyId(db);if(!familyId)return false;
  const dismissal=await db.prepare("SELECT 1 AS dismissed FROM sample_family_dismissals WHERE user_id=?").bind(userId).first();
  if(dismissal)return false;
  await db.prepare("INSERT OR IGNORE INTO family_members(family_id,user_id,role,joined_at) VALUES(?,?,'viewer',?)")
    .bind(familyId,userId,now()).run();
  return true;
}
async function isSampleFamily(db:D1Database,familyId:string):Promise<boolean>{
  const row=await db.prepare("SELECT 1 AS sample FROM families WHERE id=? AND is_sample=1").bind(familyId).first();
  return !!row;
}
const textOrNull = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;
const yearOrNull = (v: unknown) => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 9999 ? Number(v) : null;
const parentTypes = ["biological_parent", "adoptive_parent", "step_parent"];
const relationshipTypes = [...parentTypes, "spouse", "partner", "sibling"];

type IdentityMatchingPolicy = { enabled:boolean; allowPartial:boolean; minMatchingTokens:number; ignoreCase:boolean; ignorePunctuation:boolean; allowMissingMiddle:boolean; allowTokenOrderVariations:boolean };
const DEFAULT_IDENTITY_MATCHING_POLICY: IdentityMatchingPolicy = { enabled:true, allowPartial:true, minMatchingTokens:1, ignoreCase:true, ignorePunctuation:true, allowMissingMiddle:true, allowTokenOrderVariations:true };
function parseIdentityMatchingPolicy(value: unknown): IdentityMatchingPolicy | null {
  if(!isObject(value))return null;
  const {enabled,allowPartial,minMatchingTokens,ignoreCase,ignorePunctuation,allowMissingMiddle,allowTokenOrderVariations}=value;
  if(typeof enabled!=="boolean"||typeof allowPartial!=="boolean"||!Number.isInteger(minMatchingTokens)||Number(minMatchingTokens)<1||Number(minMatchingTokens)>8||
    typeof ignoreCase!=="boolean"||typeof ignorePunctuation!=="boolean"||typeof allowMissingMiddle!=="boolean"||typeof allowTokenOrderVariations!=="boolean")return null;
  return {enabled,allowPartial,minMatchingTokens:Number(minMatchingTokens),ignoreCase,ignorePunctuation,allowMissingMiddle,allowTokenOrderVariations};
}
function identityNameTokens(value:string,policy:IdentityMatchingPolicy):string[]{
  let normalized=value.normalize("NFKC").trim();
  if(policy.ignoreCase)normalized=normalized.toLocaleLowerCase();
  if(policy.ignorePunctuation)normalized=normalized.replace(/[\p{P}\p{S}]+/gu," ");
  return normalized.split(/\s+/u).filter(Boolean);
}
export function identityNamesMatch(accountName:string,profileName:string,policy:IdentityMatchingPolicy=DEFAULT_IDENTITY_MATCHING_POLICY):boolean{
  if(!policy.enabled)return true;
  const account=identityNameTokens(accountName,policy),profile=identityNameTokens(profileName,policy);
  if(!account.length||!profile.length)return false;
  const shorter=account.length<=profile.length?account:profile,longer=account.length<=profile.length?profile:account;
  if(shorter.length<policy.minMatchingTokens)return false;
  if((!policy.allowPartial||!policy.allowMissingMiddle)&&shorter.length!==longer.length)return false;
  if(policy.allowTokenOrderVariations)return shorter.every(token=>longer.includes(token));
  let last=-1;
  return shorter.every(token=>{const index=longer.indexOf(token,last+1);if(index<0)return false;last=index;return true;});
}
async function getIdentityMatchingPolicy(db:D1Database):Promise<IdentityMatchingPolicy>{
  const row=await db.prepare("SELECT value_json FROM platform_settings WHERE key='identity_name_matching_policy'").first<{value_json:string}>();
  if(!row)return DEFAULT_IDENTITY_MATCHING_POLICY;
  try{return parseIdentityMatchingPolicy(JSON.parse(row.value_json))??DEFAULT_IDENTITY_MATCHING_POLICY;}catch{return DEFAULT_IDENTITY_MATCHING_POLICY;}
}
async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const authResponse=await authRoute(request,env,url);if(authResponse)return authResponse;
  const denied = await authorize(request, env);
  if (denied) return denied;
  if(env.APP_ENV==="development")await ensureDevUser(env.DB);
  const session=await currentSession(request,env.DB);
  if(env.APP_ENV!=="development"&&!session)return fail(401,"unauthorized","Please sign in with Google.");
  const actorUserId=session?.id??"dev-owner";
  const superAdmin=!!session&&await isSuperAdmin(env.DB,session.id);

  const bridgeResponse=await handleFamilyBridgeRoute(request,env,url,actorUserId);
  if(bridgeResponse)return bridgeResponse;

  if(url.pathname==="/v1/onboarding/sample-access"&&request.method==="POST"){
    const attached=await ensureSampleAccess(env.DB,actorUserId);
    const familyId=attached?await sampleFamilyId(env.DB):null;
    return json({data:{available:!!familyId,attached:!!familyId, familyId, role:familyId?"viewer":null}});
  }
  if(url.pathname==="/v1/onboarding/sample-access"&&request.method==="DELETE"){
    const familyId=await sampleFamilyId(env.DB);
    if(!familyId)return json({data:{removed:false}});
    const timestamp=now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sample_family_dismissals(user_id,dismissed_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET dismissed_at=excluded.dismissed_at").bind(actorUserId,timestamp),
      env.DB.prepare("DELETE FROM family_members WHERE family_id=? AND user_id=? AND role='viewer'").bind(familyId,actorUserId),
    ]);
    return json({data:{removed:true, familyId}});
  }

  if(url.pathname==="/v1/platform/me"&&request.method==="GET"){
    return json({data:{isSuperAdmin:superAdmin,user:session?{id:session.id,email:session.email,displayName:session.displayName}:null}});
  }
  if(url.pathname==="/v1/platform/identity-matching-policy"&&(request.method==="GET"||request.method==="PUT")){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    if(request.method==="GET")return json({data:await getIdentityMatchingPolicy(env.DB)});
    const input=await body(request),policy=parseIdentityMatchingPolicy(input?.policy);
    if(!policy)return fail(400,"invalid_identity_matching_policy","Provide valid global identity matching settings. Minimum matching tokens must be between 1 and 8.");
    const previous=await getIdentityMatchingPolicy(env.DB),timestamp=now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO platform_settings(key,value_json,updated_by_user_id,updated_at) VALUES('identity_name_matching_policy',?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_user_id=excluded.updated_by_user_id,updated_at=excluded.updated_at")
        .bind(JSON.stringify(policy),actorUserId,timestamp),
      env.DB.prepare("INSERT INTO platform_audit_logs(id,actor_user_id,action,target_type,target_id,reason,metadata,created_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(id(),actorUserId,"identity.matching_policy_updated","platform_setting","identity_name_matching_policy","Updated global identity name-matching policy",JSON.stringify({before:previous,after:policy}),timestamp)
    ]);
    return json({data:policy});
  }
  if(url.pathname==="/v1/platform/overview"&&request.method==="GET"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const [users,families]=await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{count:number}>(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM families").first<{count:number}>()
    ]);
    return json({data:{userCount:users?.count??0,familyCount:families?.count??0}});
  }
  if(url.pathname==="/v1/platform/users"&&request.method==="GET"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const result=await env.DB.prepare(`SELECT u.id,u.email,u.display_name,u.avatar_url,u.created_at,
      CASE WHEN sa.user_id IS NULL THEN 0 ELSE 1 END AS is_super_admin,
      (SELECT COUNT(*) FROM family_members fm WHERE fm.user_id=u.id) AS family_count
      FROM users u LEFT JOIN platform_super_admins sa ON sa.user_id=u.id ORDER BY u.created_at DESC`).all();
    return json({data:result.results});
  }
  if(url.pathname==="/v1/platform/families"&&request.method==="GET"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const result=await env.DB.prepare(`SELECT f.id,f.name,f.created_at,f.updated_at,u.email AS owner_email,
      (SELECT COUNT(*) FROM family_members fm WHERE fm.family_id=f.id) AS member_count,
      (SELECT COUNT(*) FROM persons p WHERE p.family_id=f.id) AS person_count
      FROM families f JOIN users u ON u.id=f.owner_user_id ORDER BY f.created_at DESC`).all();
    return json({data:result.results});
  }
  const supportAccess=url.pathname.match(/^\/v1\/platform\/families\/([^/]+)\/support-access$/);
  if(supportAccess&&request.method==="POST"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const familyId=supportAccess[1],input=await body(request),reason=typeof input?.reason==="string"?input.reason.trim():"";
    if(reason.length<12||reason.length>500)return fail(400,"support_reason_required","Provide a clear support or recovery reason (12–500 characters).");
    const family=await env.DB.prepare("SELECT id,name FROM families WHERE id=?").bind(familyId).first<{id:string;name:string}>();
    if(!family)return fail(404,"family_not_found","Family not found.");
    await writePlatformAudit(env.DB,actorUserId,"family.support_access","family",familyId,reason,{familyName:family.name});
    const people=await env.DB.prepare(`SELECT id,given_name,middle_name,family_name,display_name,gender,life_status,
      birth_date_kind,birth_exact_date,birth_year,birth_range_start_year,birth_range_end_year,birth_original_text,birth_place,birth_country,
      death_date_kind,death_exact_date,death_year,death_range_start_year,death_range_end_year,death_original_text,biography
      FROM persons WHERE family_id=? ORDER BY family_name,given_name`).bind(familyId).all();
    const relationships=await env.DB.prepare("SELECT id,from_person_id,to_person_id,relationship_type FROM relationships WHERE family_id=?").bind(familyId).all();
    return json({data:{family,people:people.results,relationships:relationships.results,auditLogged:true}});
  }
  const platformExport=url.pathname.match(/^\/v1\/platform\/families\/([^/]+)\/export$/);
  if(platformExport&&request.method==="POST"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const familyId=platformExport[1],input=await body(request),reason=typeof input?.reason==="string"?input.reason.trim():"";
    if(reason.length<12||reason.length>500)return fail(400,"support_reason_required","Provide a clear export reason (12–500 characters).");
    const family=await env.DB.prepare("SELECT id,name FROM families WHERE id=?").bind(familyId).first<{id:string;name:string}>();
    if(!family)return fail(404,"family_not_found","Family not found.");
    await writePlatformAudit(env.DB,actorUserId,"family.export","family",familyId,reason,{familyName:family.name});
    const [people,relationships]=await Promise.all([
      env.DB.prepare("SELECT * FROM persons WHERE family_id=? ORDER BY family_name,given_name").bind(familyId).all(),
      env.DB.prepare("SELECT id,from_person_id,to_person_id,relationship_type,metadata_json,created_at FROM relationships WHERE family_id=? ORDER BY created_at").bind(familyId).all(),
    ]);
    return json({data:{family,people:people.results,relationships:relationships.results,auditLogged:true}});
  }
  if(url.pathname==="/v1/platform/audit-logs"&&request.method==="GET"){
    if(!superAdmin)return fail(403,"platform_admin_required","Super Admin access is required.");
    const result=await env.DB.prepare(`SELECT l.id,l.actor_user_id,u.email AS actor_email,l.action,l.target_type,l.target_id,l.reason,l.metadata,l.created_at
      FROM platform_audit_logs l JOIN users u ON u.id=l.actor_user_id ORDER BY l.created_at DESC LIMIT 200`).all();
    return json({data:result.results});
  }

  const familyPath=url.pathname.match(/^\/v1\/families\/([^/]+)(?:\/|$)/);
  if(familyPath&&["POST","PUT","PATCH","DELETE"].includes(request.method)&&await isSampleFamily(env.DB,familyPath[1])){
    return fail(403,"sample_read_only","The shared sample is read-only. Export it and import the workbook into a family you own to make changes.");
  }

  if (url.pathname === "/v1/families" && request.method === "GET") {
    const result = await env.DB.prepare(`
      SELECT f.id,f.name,f.created_at,f.updated_at,fm.role,f.is_sample,
        'direct' AS accessSource,fm.role AS effectiveRole,NULL AS bridgeId
      FROM families f JOIN family_members fm ON fm.family_id=f.id
      WHERE fm.user_id=?
      UNION ALL
      SELECT f.id,f.name,f.created_at,f.updated_at,'viewer' AS role,f.is_sample,
        'bridge' AS accessSource,'viewer' AS effectiveRole,
        (SELECT group_concat(b2.id, ',') FROM family_bridges b2
          JOIN family_members source2 ON source2.family_id=CASE WHEN b2.family_a_id=f.id THEN b2.family_b_id ELSE b2.family_a_id END
            AND source2.user_id=?
          WHERE b2.status='active' AND (b2.family_a_id=f.id OR b2.family_b_id=f.id)) AS bridgeId
      FROM families f
      WHERE EXISTS (
        SELECT 1 FROM family_bridges b
        JOIN family_members source_member
          ON source_member.family_id=CASE WHEN b.family_a_id=f.id THEN b.family_b_id ELSE b.family_a_id END
         AND source_member.user_id=?
        WHERE b.status='active' AND (b.family_a_id=f.id OR b.family_b_id=f.id)
      )
      AND NOT EXISTS (SELECT 1 FROM family_members direct_member WHERE direct_member.family_id=f.id AND direct_member.user_id=?)
      ORDER BY created_at DESC
    `).bind(actorUserId,actorUserId,actorUserId,actorUserId).all();
    return json({data:result.results});
  }
  if (url.pathname === "/v1/families" && request.method === "POST") {
    const input = await body(request);
    if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 120) return fail(400,"invalid_name","Family name must contain between 1 and 120 characters.");
    const familyId=id(), t=now(), name=input.name.trim();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO families(id,name,owner_user_id,privacy,created_at,updated_at) VALUES(?,?,?,'private',?,?)").bind(familyId,name,actorUserId,t,t),
      env.DB.prepare("INSERT INTO family_members(family_id,user_id,role,joined_at) VALUES(?,?,'owner',?)").bind(familyId,actorUserId,t),
      env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) VALUES(?,?,?,'family',?,'family.created',?,?)").bind(id(),familyId,actorUserId,familyId,JSON.stringify({name}),t)
    ]);
    return json({data:{id:familyId,name,role:"owner",createdAt:t}},{status:201});
  }


  const familyMembersMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/members$/);
  if(familyMembersMatch&&request.method==="GET"){
    const familyId=familyMembersMatch[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(!role)return fail(404,"family_not_found","Family not found.");
    if(await isSampleFamily(env.DB,familyId))return json({data:[]});
    if(role==="viewer")return fail(403,"forbidden","Viewer access cannot view the family member roster.");
    const members=await env.DB.prepare("SELECT u.id,u.email,u.display_name,u.avatar_url,fm.role,fm.joined_at FROM family_members fm JOIN users u ON u.id=fm.user_id WHERE fm.family_id=? ORDER BY CASE fm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END,fm.joined_at").bind(familyId).all();
    return json({data:members.results});
  }
  const familyInvitationsMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/invitations$/);
  if(familyInvitationsMatch&&request.method==="POST"){
    const familyId=familyInvitationsMatch[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(role!=="owner"&&role!=="admin")return fail(role?403:404,"forbidden","Only a family owner or admin can invite collaborators.");
    const ipLimited=await enforceRateLimit(request,env.DB,"invitation_create_ip",20,60*60*1000);
    if(ipLimited)return ipLimited;
    const userLimited=await enforceRateLimit(request,env.DB,"invitation_create_user",10,60*60*1000,actorUserId);
    if(userLimited)return userLimited;
    const input=await body(request),email=textOrNull(input?.email)?.toLowerCase()||null;
    const offeredRole=typeof input?.role==="string"?input.role:"viewer";
    if(!email||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return fail(400,"invalid_invitee_email","Provide a valid email address for the invitation.");
    if(!["admin","editor","viewer"].includes(offeredRole))return fail(400,"invalid_invitation_role","Invitations can offer Admin, Editor or Viewer access.");
    if(role==="admin"&&offeredRole==="admin")return fail(403,"role_assignment_forbidden","Family admins can invite Editors or Viewers, not other Admins.");
    const existing=await env.DB.prepare("SELECT u.id,fm.role FROM users u LEFT JOIN family_members fm ON fm.user_id=u.id AND fm.family_id=? WHERE lower(u.email)=lower(?) LIMIT 1").bind(familyId,email).first<{id:string;role:string|null}>();
    if(existing?.role)return fail(409,"already_a_member","This user is already a member of the family.");
    const codeBytes=new Uint8Array(32);crypto.getRandomValues(codeBytes);const code=base64Url(codeBytes),created=now(),expires=new Date(Date.now()+7*24*60*60*1000).toISOString();
    const invitationId=id(),auditId=id();
    const results=await env.DB.batch([
      env.DB.prepare(`INSERT INTO invitations(id,family_id,inviter_user_id,invitee_email,invite_code_hash,offered_role,status,expires_at,created_at)
        SELECT ?,f.id,?,?,?,?,'pending',?,? FROM families f
        WHERE f.id=? AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=f.id AND actor.user_id=?
          AND actor.role IN ('owner','admin') AND (actor.role='owner' OR ?<>'admin'))`)
        .bind(invitationId,actorUserId,email,await sha256(code),offeredRole,expires,created,familyId,actorUserId,offeredRole),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,?,?, 'invitation',?,'invitation.created',?,? WHERE changes()=1`)
        .bind(auditId,familyId,actorUserId,email,JSON.stringify({email,role:offeredRole,expiresAt:expires}),created)
    ]);
    const changes=(results[0] as {meta?:{changes?:number}}|undefined)?.meta?.changes??0;
    if(!changes)return fail(409,"invitation_create_unavailable","Your permissions or the family changed. Refresh and try again.");
    const family=await env.DB.prepare("SELECT name FROM families WHERE id=?").bind(familyId).first<{name:string}>();
    const emailResult=await sendInvitationEmail(env,{to:email,inviteCode:code,role:offeredRole,expiresAt:expires,familyName:family?.name??"your family"});
    return json({data:{inviteCode:code,email,role:offeredRole,expiresAt:expires,emailSent:emailResult.sent}},{status:201});
  }
  if(familyInvitationsMatch&&request.method==="GET"){
    const familyId=familyInvitationsMatch[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(role!=="owner"&&role!=="admin")return fail(role?403:404,"forbidden","Only a family owner or admin can view invitations.");
    const invitations=await env.DB.prepare(`SELECT id,invitee_email,offered_role,status,expires_at,created_at
      FROM invitations WHERE family_id=? AND status='pending' AND expires_at>? ORDER BY created_at DESC`).bind(familyId,now()).all();
    return json({data:invitations.results});
  }
  const invitationRevokeMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/invitations\/([^/]+)$/);
  if(invitationRevokeMatch&&request.method==="DELETE"){
    const familyId=invitationRevokeMatch[1],invitationId=invitationRevokeMatch[2],role=await roleFor(env.DB,familyId,actorUserId);
    if(role!=="owner"&&role!=="admin")return fail(role?403:404,"forbidden","Only a family owner or admin can revoke invitations.");
    const timestamp=now();
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE invitations SET status='revoked',revoked_at=?,revoked_by_user_id=? WHERE id=? AND family_id=? AND status='pending' AND expires_at>? AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(timestamp,actorUserId,invitationId,familyId,timestamp,familyId,actorUserId),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,?,?, 'invitation',?,'invitation.revoked',?,? WHERE changes()=1`).bind(id(),familyId,actorUserId,invitationId,JSON.stringify({invitationId}),timestamp),
    ]);
    const changes=(results[0] as {meta?:{changes?:number}}|undefined)?.meta?.changes??0;
    if(!changes)return fail(404,"invitation_unavailable","This pending invitation is no longer available.");
    return json({data:{id:invitationId,revoked:true}});
  }
  if(url.pathname==="/v1/invitations"&&request.method==="GET"){
    if(!session)return fail(401,"not_authenticated","Sign in with Google to view your invitations.");
    const limited=await enforceRateLimit(request,env.DB,"invitation_inbox_user",60,60*60*1000,actorUserId);
    if(limited)return limited;
    const invitations=await env.DB.prepare(`SELECT i.id,i.invitee_email,i.offered_role,i.expires_at,i.created_at,
      f.id AS family_id,f.name AS family_name,u.display_name AS inviter_name
      FROM invitations i
      JOIN families f ON f.id=i.family_id
      JOIN users u ON u.id=i.inviter_user_id
      WHERE lower(i.invitee_email)=lower(?) AND i.status='pending' AND i.expires_at>?
      ORDER BY i.created_at DESC`).bind(session.email,now()).all();
    return json({data:invitations.results});
  }
  const invitationAcceptMatch=url.pathname.match(/^\/v1\/invitations\/([^/]+)\/accept$/);
  if(invitationAcceptMatch&&request.method==="POST"){
    const ipLimited=await enforceRateLimit(request,env.DB,"invitation_accept_ip",30,60*60*1000);
    if(ipLimited)return ipLimited;
    if(!session)return fail(401,"not_authenticated","Sign in with Google before accepting an invitation.");
    const userLimited=await enforceRateLimit(request,env.DB,"invitation_accept_user",20,60*60*1000,actorUserId);
    if(userLimited)return userLimited;
    const code=invitationAcceptMatch[1],hash=await sha256(code),timestamp=now();
    const invitation=await env.DB.prepare("SELECT id,family_id,invitee_email,offered_role,status,expires_at FROM invitations WHERE invite_code_hash=? OR id=?").bind(hash,code).first<{id:string;family_id:string;invitee_email:string|null;offered_role:string;status:string;expires_at:string}>();
    if(!invitation||invitation.status!=="pending"||invitation.expires_at<=timestamp)return fail(404,"invitation_unavailable","This invitation is invalid, expired or no longer available.");
    if(invitation.invitee_email&&invitation.invitee_email.toLowerCase()!==session.email.toLowerCase())return fail(403,"invitation_email_mismatch","Sign in with the Google account that received this invitation.");
    const member=await env.DB.prepare("SELECT role FROM family_members WHERE family_id=? AND user_id=?").bind(invitation.family_id,actorUserId).first();
    if(member)return fail(409,"already_a_member","You are already a member of this family.");
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE invitations SET status='accepted',accepted_at=?,accepted_by_user_id=? WHERE id=? AND status='pending' AND expires_at>?").bind(timestamp,actorUserId,invitation.id,timestamp),
      env.DB.prepare(`INSERT INTO family_members(family_id,user_id,role,joined_at)
        SELECT family_id,?,?,? FROM invitations WHERE id=? AND changes()=1`).bind(actorUserId,invitation.offered_role,timestamp,invitation.id),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,family_id,?,'invitation',?,'invitation.accepted',?,? FROM invitations WHERE id=? AND changes()=1`)
        .bind(id(),actorUserId,invitation.id,JSON.stringify({role:invitation.offered_role}),timestamp,invitation.id)
    ]);
    const changes=(results[0] as {meta?:{changes?:number}}|undefined)?.meta?.changes??0;
    if(!changes)return fail(404,"invitation_unavailable","This invitation is invalid, expired or no longer available.");
    return json({data:{familyId:invitation.family_id,role:invitation.offered_role,accepted:true}});
  }
  const familyMemberRoleMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/members\/([^/]+)$/);
  if(familyMemberRoleMatch&&request.method==="PUT"){
    const familyId=familyMemberRoleMatch[1],targetUserId=familyMemberRoleMatch[2],actorRole=await roleFor(env.DB,familyId,actorUserId);
    if(actorRole!=="owner"&&actorRole!=="admin")return fail(actorRole?403:404,"forbidden","Only a family owner or admin can manage member roles.");
    const input=await body(request),newRole=typeof input?.role==="string"?input.role:"";
    if(!["admin","editor","viewer"].includes(newRole))return fail(400,"invalid_member_role","Choose Admin, Editor or Viewer.");
    if(actorRole==="admin"&&newRole==="admin")return fail(403,"role_assignment_forbidden","Family admins cannot assign Admin privileges.");
    const target=await env.DB.prepare("SELECT role FROM family_members WHERE family_id=? AND user_id=?").bind(familyId,targetUserId).first<{role:string}>();
    if(!target)return fail(404,"member_not_found","Family member not found.");
    if(target.role==="owner")return fail(409,"owner_role_protected","Use the ownership transfer workflow to change the family owner.");
    if(actorRole==="admin"&&target.role==="admin")return fail(403,"role_assignment_forbidden","Family admins cannot modify another Admin.");
    const timestamp=now();
    const results=await env.DB.batch([
      env.DB.prepare(`UPDATE family_members AS target SET role=?
        WHERE target.family_id=? AND target.user_id=? AND target.role=? AND target.role<>'owner'
          AND EXISTS (SELECT 1 FROM family_members AS actor WHERE actor.family_id=? AND actor.user_id=?
            AND actor.role IN ('owner','admin')
            AND (actor.role='owner' OR (?<>'admin' AND target.role<>'admin')))`).bind(newRole,familyId,targetUserId,target.role,familyId,actorUserId,newRole),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,?,?, 'family_member',?,'member.role_changed',?,? WHERE changes()=1`).bind(id(),familyId,actorUserId,targetUserId,JSON.stringify({from:target.role,to:newRole}),timestamp)
    ]);
    const changes=(results[0] as {meta?:{changes?:number}}|undefined)?.meta?.changes??0;
    if(!changes)return fail(409,"member_change_unavailable","The member or your permissions changed. Refresh and try again.");
    return json({data:{userId:targetUserId,role:newRole}});
  }
  if(familyMemberRoleMatch&&request.method==="DELETE"){
    const familyId=familyMemberRoleMatch[1],targetUserId=familyMemberRoleMatch[2],actorRole=await roleFor(env.DB,familyId,actorUserId);
    if(actorRole!=="owner"&&actorRole!=="admin")return fail(actorRole?403:404,"forbidden","Only a family owner or admin can remove a member.");
    const target=await env.DB.prepare("SELECT role FROM family_members WHERE family_id=? AND user_id=?").bind(familyId,targetUserId).first<{role:string}>();
    if(!target)return fail(404,"member_not_found","Family member not found.");
    if(target.role==="owner")return fail(409,"owner_role_protected","The family owner cannot be removed. Transfer ownership first.");
    if(actorRole==="admin"&&target.role==="admin")return fail(403,"role_assignment_forbidden","Family admins cannot remove another Admin.");
    const timestamp=now();
    const results=await env.DB.batch([
      env.DB.prepare(`DELETE FROM family_members AS target
        WHERE target.family_id=? AND target.user_id=? AND target.role=? AND target.role<>'owner'
          AND EXISTS (SELECT 1 FROM family_members AS actor WHERE actor.family_id=? AND actor.user_id=?
            AND actor.role IN ('owner','admin')
            AND (actor.role='owner' OR target.role<>'admin'))`).bind(familyId,targetUserId,target.role,familyId,actorUserId),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,?,?, 'family_member',?,'member.removed',?,? WHERE changes()=1`).bind(id(),familyId,actorUserId,targetUserId,JSON.stringify({role:target.role}),timestamp)
    ]);
    const changes=(results[0] as {meta?:{changes?:number}}|undefined)?.meta?.changes??0;
    if(!changes)return fail(409,"member_change_unavailable","The member or your permissions changed. Refresh and try again.");
    return json({data:{userId:targetUserId,removed:true}});
  }

  const familyDeleteMatch=url.pathname.match(/^\/v1\/families\/([^/]+)$/);
  if (familyDeleteMatch && request.method === "DELETE") {
    const familyId=familyDeleteMatch[1], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (role !== "owner") return fail(403,"forbidden","Only the family owner can delete this family.");
    const input=await body(request);
    if (input?.confirmed !== true) return fail(400,"confirmation_required","Explicit confirmation is required.");
    const family=await env.DB.prepare("SELECT name FROM families WHERE id=?").bind(familyId).first<{name:string}>();
    if (!family) return fail(404,"family_not_found","Family not found.");
    const portraits=await env.DB.prepare("SELECT object_key FROM media WHERE family_id=? AND media_type='person_portrait'")
      .bind(familyId).all<{object_key:string}>();
    try {
      const statements=[
        env.DB.prepare("DELETE FROM families WHERE id=? AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role='owner')").bind(familyId,familyId,actorUserId),
        ...(portraits.results??[]).map(item=>env.DB.prepare("INSERT OR IGNORE INTO person_photo_cleanup(object_key,created_at) SELECT ?,? WHERE changes()=1")
          .bind(item.object_key,now()))
      ];
      const results=await env.DB.batch(statements);
      if(!results[0]?.meta.changes)return fail(409,"family_delete_unavailable","The family ownership changed before deletion could complete.");
      if(env.PERSON_PHOTOS)await cleanupQueuedPersonPhotoObjects(env.DB,env.PERSON_PHOTOS,50).catch(()=>0);
      const photoCleanupPending=await countPendingPersonPhotoCleanup(env.DB,`families/${familyId}/`).catch(()=>portraits.results?.length??0);
      return json({data:{id:familyId,name:family.name,deleted:true,photoCleanupPending}});
    } catch {
      return fail(409,"family_delete_blocked","This family could not be deleted because dependent records are protected. No family data was intentionally changed.");
    }
  }


  // Identity claims are separate from family membership and never grant additional access.
  const identityMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/identity$/);
  if(identityMatch&&request.method==="GET"){
    const familyId=identityMatch[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(!role)return fail(404,"family_not_found","Family not found.");
    const [link,claims,pending,linkedPeople]=await Promise.all([
      env.DB.prepare("SELECT l.person_id,p.display_name,l.linked_at FROM person_identity_links l JOIN persons p ON p.id=l.person_id WHERE l.family_id=? AND l.user_id=?").bind(familyId,actorUserId).first(),
      env.DB.prepare("SELECT c.id,c.person_id,p.display_name,c.status,c.requested_at,c.reviewed_at,c.review_reason FROM person_identity_claims c JOIN persons p ON p.id=c.person_id WHERE c.family_id=? AND c.requester_user_id=? ORDER BY c.requested_at DESC").bind(familyId,actorUserId).all(),
      role==="owner"||role==="admin" ? env.DB.prepare("SELECT c.id,c.person_id,p.display_name,c.requester_user_id,u.display_name AS requester_name,u.email AS requester_email,c.requested_at FROM person_identity_claims c JOIN persons p ON p.id=c.person_id JOIN users u ON u.id=c.requester_user_id WHERE c.family_id=? AND c.status='pending' ORDER BY c.requested_at").bind(familyId).all() : Promise.resolve({results:[]}),
      env.DB.prepare("SELECT person_id FROM person_identity_links WHERE family_id=?").bind(familyId).all<{person_id:string}>()
    ]);
    return json({data:{link:link??null,claims:claims.results,pendingClaims:pending.results,linkedPersonIds:linkedPeople.results.map(row=>row.person_id),canReview:role==="owner"||role==="admin",canDirectClaim:role==="owner",matchingPolicy:await getIdentityMatchingPolicy(env.DB)}});
  }
  const claimCollection=url.pathname.match(/^\/v1\/families\/([^/]+)\/identity-claims$/);
  if(claimCollection&&request.method==="POST"){
    const familyId=claimCollection[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(!role)return fail(404,"family_not_found","Family not found.");
    const input=await body(request),personId=textOrNull(input?.personId);
    if(!personId)return fail(400,"person_required","Select an existing person record.");
    const person=await env.DB.prepare("SELECT id,given_name,middle_name,family_name,display_name FROM persons WHERE id=? AND family_id=?").bind(personId,familyId).first<{id:string;given_name:string;middle_name:string|null;family_name:string|null;display_name:string|null}>();
    if(!person)return fail(404,"person_not_found","That person does not belong to this family.");
    const linked=await env.DB.prepare("SELECT person_id,user_id,linked_at FROM person_identity_links WHERE family_id=? AND (user_id=? OR person_id=?) LIMIT 1").bind(familyId,actorUserId,personId).first<{person_id:string;user_id:string;linked_at:string}>();
    if(linked){
      if(linked.person_id===personId&&linked.user_id===actorUserId)return json({data:{personId,status:"approved",linkedAt:linked.linked_at,reused:true}});
      return fail(409,"identity_already_linked","This account or person is already linked to a different family profile.");
    }
    const t=now();
    if(role==="owner"){
      try{
        const results=await env.DB.batch([
          env.DB.prepare("INSERT INTO person_identity_links(family_id,person_id,user_id,linked_by_user_id,linked_at) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role='owner') AND EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=?)").bind(familyId,personId,actorUserId,actorUserId,t,familyId,actorUserId,personId,familyId),
          env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'identity.claimed_directly',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,personId,JSON.stringify({userId:actorUserId}),t)
        ]);
        if(!results[0]?.meta.changes)return fail(409,"claim_unavailable","Your family membership or the selected person changed before the identity could be linked.");
      }catch{
        const existing=await env.DB.prepare("SELECT person_id,user_id,linked_at FROM person_identity_links WHERE family_id=? AND (user_id=? OR person_id=?) LIMIT 1").bind(familyId,actorUserId,personId).first<{person_id:string;user_id:string;linked_at:string}>();
        if(existing?.person_id===personId&&existing.user_id===actorUserId)return json({data:{personId,status:"approved",linkedAt:existing.linked_at,reused:true}});
        return fail(409,"identity_conflict","This person or account has already been linked.");
      }
      return json({data:{personId,status:"approved",linkedAt:t}},{status:201});
    }
    const matchingPolicy=await getIdentityMatchingPolicy(env.DB);
    const requester=await env.DB.prepare("SELECT display_name FROM users WHERE id=?").bind(actorUserId).first<{display_name:string}>();
    const profileName=[person.given_name,person.middle_name,person.family_name].filter(Boolean).join(" ")||person.display_name||"";
    if(matchingPolicy.enabled&&!identityNamesMatch(requester?.display_name??"",profileName,matchingPolicy))
      return fail(403,"identity_name_mismatch","Your Google account name does not match this profile closely enough to request a claim.");
    const otherPending=await env.DB.prepare("SELECT id,person_id FROM person_identity_claims WHERE family_id=? AND requester_user_id=? AND status='pending' LIMIT 1")
      .bind(familyId,actorUserId).first<{id:string;person_id:string}>();
    if(otherPending&&otherPending.person_id!==personId)
      return fail(409,"identity_claim_already_pending","You already have a pending claim for another profile in this family.");
    const existingClaim=await env.DB.prepare("SELECT id,person_id,status,requested_at FROM person_identity_claims WHERE family_id=? AND person_id=? AND requester_user_id=? AND status='pending'").bind(familyId,personId,actorUserId).first<{id:string;person_id:string;status:string;requested_at:string}>();
    if(existingClaim)return json({data:{id:existingClaim.id,personId:existingClaim.person_id,status:"pending",requestedAt:existingClaim.requested_at,reused:true}});
    const claimId=id();
    try{
      const results=await env.DB.batch([
        env.DB.prepare("INSERT INTO person_identity_claims(id,family_id,person_id,requester_user_id,status,requested_at) SELECT ?,?,?,?,'pending',? WHERE EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=?) AND EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=?) AND NOT EXISTS (SELECT 1 FROM person_identity_claims pending WHERE pending.family_id=? AND pending.requester_user_id=? AND pending.status='pending')").bind(claimId,familyId,personId,actorUserId,t,familyId,actorUserId,personId,familyId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'identity.claim_requested',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,personId,JSON.stringify({claimId}),t)
      ]);
      if(!results[0]?.meta.changes)return fail(409,"claim_unavailable","Your family membership or the selected person changed before the claim could be created.");
    }catch{
      const racedClaim=await env.DB.prepare("SELECT id,person_id,status,requested_at FROM person_identity_claims WHERE family_id=? AND person_id=? AND requester_user_id=? AND status='pending'").bind(familyId,personId,actorUserId).first<{id:string;person_id:string;status:string;requested_at:string}>();
      if(racedClaim)return json({data:{id:racedClaim.id,personId:racedClaim.person_id,status:"pending",requestedAt:racedClaim.requested_at,reused:true}});
      return fail(409,"claim_already_pending","A pending claim already exists or an identity association is already in place.");
    }
    return json({data:{id:claimId,personId,status:"pending",requestedAt:t}},{status:201});
  }
  const claimReview=url.pathname.match(/^\/v1\/families\/([^/]+)\/identity-claims\/([^/]+)\/review$/);
  if(claimReview&&request.method==="POST"){
    const familyId=claimReview[1],claimId=claimReview[2],role=await roleFor(env.DB,familyId,actorUserId);
    if(role!=="owner"&&role!=="admin")return fail(role?403:404,"forbidden","Only the family owner or admin can review claims.");
    const input=await body(request),decision=input?.decision,reason=textOrNull(input?.reason);
    if(decision!=="approve"&&decision!=="reject")return fail(400,"invalid_claim_decision","Choose approve or reject.");
    const claim=await env.DB.prepare("SELECT id,person_id,requester_user_id,status FROM person_identity_claims WHERE id=? AND family_id=?").bind(claimId,familyId).first<{id:string;person_id:string;requester_user_id:string;status:string}>();
    if(!claim||claim.status!=="pending")return fail(404,"claim_unavailable","This pending claim is no longer available.");
    if(claim.requester_user_id===actorUserId)return fail(403,"self_review_forbidden","You cannot review your own claim.");
    const t=now();
    if(decision==="reject"){
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE person_identity_claims SET status='rejected',reviewed_by_user_id=?,reviewed_at=?,review_reason=? WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(actorUserId,t,reason,claimId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'identity.claim_rejected',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,claim.person_id,JSON.stringify({claimId,requesterUserId:claim.requester_user_id,reason}),t)
      ]);
      if(results[0]?.meta?.changes!==1)return fail(409,"claim_unavailable","This pending claim has already been reviewed.");
      return json({data:{id:claimId,status:"rejected",reviewedAt:t}});
    }
    try{
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE person_identity_claims SET status='approved',reviewed_by_user_id=?,reviewed_at=?,review_reason=? WHERE id=? AND status='pending' AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(actorUserId,t,reason,claimId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO person_identity_links(family_id,person_id,user_id,linked_by_user_id,linked_at) SELECT ?,?,?,?,? WHERE changes()=1").bind(familyId,claim.person_id,claim.requester_user_id,actorUserId,t),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'identity.claim_approved',?,? WHERE EXISTS (SELECT 1 FROM person_identity_claims WHERE id=? AND status='approved' AND reviewed_by_user_id=? AND reviewed_at=?) AND EXISTS (SELECT 1 FROM person_identity_links WHERE family_id=? AND person_id=? AND user_id=?)").bind(id(),familyId,actorUserId,claim.person_id,JSON.stringify({claimId,requesterUserId:claim.requester_user_id}),t,claimId,actorUserId,t,familyId,claim.person_id,claim.requester_user_id)
      ]);
      if((results[0] as D1Result<unknown>|undefined)?.meta?.changes!==1)return fail(409,"claim_unavailable","This pending claim has already been reviewed.");
    }catch{return fail(409,"identity_conflict","This person or account has already been linked.");}
    return json({data:{id:claimId,status:"approved",personId:claim.person_id,reviewedAt:t}});
  }
  const identityUnlink=url.pathname.match(/^\/v1\/families\/([^/]+)\/identity$/);
  if(identityUnlink&&request.method==="DELETE"){
    const familyId=identityUnlink[1],role=await roleFor(env.DB,familyId,actorUserId);
    if(role!=="owner"&&role!=="admin")return fail(role?403:404,"forbidden","Only the family owner or admin can unlink an identity.");
    const input=await body(request),personId=textOrNull(input?.personId);
    if(!personId)return fail(400,"person_required","Specify the person to unlink.");
    const link=await env.DB.prepare("SELECT user_id FROM person_identity_links WHERE family_id=? AND person_id=?").bind(familyId,personId).first<{user_id:string}>();
    if(!link)return fail(404,"identity_link_not_found","No linked account exists for this person.");
    const t=now(),auditId=id();
    const results=await env.DB.batch([
      env.DB.prepare(`DELETE FROM person_identity_links WHERE family_id=? AND person_id=?
        AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))`)
        .bind(familyId,personId,familyId,actorUserId),
      env.DB.prepare(`INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at)
        SELECT ?,?,?, 'person',?,'identity.unlinked',?,? WHERE changes()=1`)
        .bind(auditId,familyId,actorUserId,personId,JSON.stringify({userId:link.user_id}),t),
      env.DB.prepare(`UPDATE person_identity_claims SET status='withdrawn',reviewed_by_user_id=?,reviewed_at=?,review_reason='Identity association removed'
        WHERE family_id=? AND person_id=? AND status='approved' AND EXISTS (SELECT 1 FROM audit_logs WHERE id=?)`)
        .bind(actorUserId,t,familyId,personId,auditId)
    ]);
    if(!results[0]?.meta.changes)return fail(409,"identity_link_unavailable","The identity link or your permissions changed. Refresh and try again.");
    return json({data:{personId,unlinked:true}});
  }

  if(url.pathname==="/v1/notifications"&&request.method==="GET"){
    const result=await env.DB.prepare("SELECT n.id,n.family_id,n.person_id,n.event_type,n.created_at,n.read_at,f.name AS family_name,p.display_name AS person_name,COALESCE(actor.display_name,'A family member') AS actor_name FROM profile_change_notifications n JOIN families f ON f.id=n.family_id JOIN persons p ON p.id=n.person_id AND p.family_id=n.family_id LEFT JOIN users actor ON actor.id=n.actor_user_id WHERE n.recipient_user_id=? ORDER BY n.created_at DESC LIMIT 50").bind(actorUserId).all();
    return json({data:result.results??[]});
  }
  const notificationRead=url.pathname.match(/^\/v1\/notifications\/([^/]+)\/read$/);
  if(notificationRead&&request.method==="POST"){
    const result=await env.DB.prepare("UPDATE profile_change_notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient_user_id=?").bind(now(),notificationRead[1],actorUserId).run();
    if(!result.meta.changes)return fail(404,"notification_not_found","This notification is unavailable.");
    return json({data:{id:notificationRead[1],read:true}});
  }

  const photoMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people\/([^/]+)\/photo(\/content|\/export-content)?$/);
  if(photoMatch){
    if(photoMatch[3]==="/export-content"&&request.method!=="GET")return fail(404,"route_not_found","Route not found.");
    const directRole=await roleFor(env.DB,photoMatch[1],actorUserId);
    const readRole=request.method==="GET"
      ? (await effectiveFamilyReadAccess(env.DB,photoMatch[1],actorUserId)).role
      : directRole;
    const canEditRelative=(request.method==="POST"||request.method==="DELETE")?await canEditPersonAsClaimedRelative(env.DB,photoMatch[1],photoMatch[2],actorUserId):false;
    return handlePersonPhoto(request,env,photoMatch[1],photoMatch[2],actorUserId,readRole,canEditRelative);
  }

  const peopleMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people$/);
  if (peopleMatch) {
    const familyId=peopleMatch[1], directRole=await roleFor(env.DB,familyId,actorUserId);
    const role=request.method==="GET" ? (await effectiveFamilyReadAccess(env.DB,familyId,actorUserId)).role : directRole;
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (request.method === "GET") {
      const result=await env.DB.prepare(`SELECT p.id,p.family_id,p.given_name,p.middle_name,p.family_name,p.display_name,p.gender,p.life_status,
        p.birth_date_kind,p.birth_exact_date,p.birth_year,p.birth_range_start_year,p.birth_range_end_year,p.birth_original_text,p.birth_place,p.birth_country,
        p.death_date_kind,p.death_exact_date,p.death_year,p.death_range_start_year,p.death_range_end_year,p.death_original_text,p.biography,p.created_at,p.updated_at,
        (SELECT '/v1/families/'||p.family_id||'/people/'||p.id||'/photo/content' FROM media m WHERE m.family_id=p.family_id AND m.person_id=p.id AND m.media_type='person_portrait' LIMIT 1) AS family_photo_url,
        (SELECT u.avatar_url FROM person_identity_links l JOIN users u ON u.id=l.user_id WHERE l.family_id=p.family_id AND l.person_id=p.id LIMIT 1) AS google_photo_url,
        CASE WHEN EXISTS (SELECT 1 FROM person_identity_links own WHERE own.family_id=p.family_id AND own.user_id=? AND (own.person_id=p.id OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=p.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=p.id) OR (r.to_person_id=own.person_id AND r.from_person_id=p.id))))) THEN 1 ELSE 0 END AS can_edit
        FROM persons p WHERE p.family_id=? ORDER BY p.family_name,p.given_name`).bind(actorUserId,familyId).all();
      return json({data:result.results});
    }
    if (request.method === "POST") {
      if (role === "viewer") return fail(403,"forbidden","Viewer access cannot add people.");
      const input=await body(request);
      if (!input || typeof input.givenName !== "string" || !input.givenName.trim() || input.givenName.trim().length>120)
        return fail(400,"invalid_given_name","Given name must contain between 1 and 120 characters.");
      const allowed=["exact","year","approximate_year","range","unknown"];
      const birthKind=typeof input.birthDateKind==="string"?input.birthDateKind:"unknown";
      const deathKind=typeof input.deathDateKind==="string"?input.deathDateKind:"unknown";
      if (!allowed.includes(birthKind)||!allowed.includes(deathKind)) return fail(400,"invalid_date_precision","Unsupported historical date precision.");
      if (input.lifeStatus === "deceased") return fail(400,"use_death_confirmation","New profiles start as alive. Marking someone deceased requires the separate confirmation workflow.");
      const personId=id(), t=now(), life="alive";
      const displayName=[textOrNull(input.givenName),textOrNull(input.middleName),textOrNull(input.familyName)].filter(Boolean).join(" ");
      try {
        const results=await env.DB.batch([
          env.DB.prepare(`INSERT INTO persons(id,family_id,given_name,middle_name,family_name,display_name,gender,life_status,
            birth_date_kind,birth_exact_date,birth_year,birth_range_start_year,birth_range_end_year,birth_original_text,birth_place,birth_country,
            death_date_kind,death_exact_date,death_year,death_range_start_year,death_range_end_year,death_original_text,
            created_by_user_id,created_at,updated_at)
            SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
            WHERE EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin','editor'))`).bind(
            personId,familyId,input.givenName.trim(),textOrNull(input.middleName),textOrNull(input.familyName),displayName,
            textOrNull(input.gender),life,birthKind,textOrNull(input.birthExactDate),yearOrNull(input.birthYear),
            yearOrNull(input.birthRangeStartYear),yearOrNull(input.birthRangeEndYear),textOrNull(input.birthOriginalText),textOrNull(input.birthPlace),textOrNull(input.birthCountry),
            deathKind,textOrNull(input.deathExactDate),yearOrNull(input.deathYear),yearOrNull(input.deathRangeStartYear),
            yearOrNull(input.deathRangeEndYear),textOrNull(input.deathOriginalText),actorUserId,t,t,familyId,actorUserId),
          env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,created_at) SELECT ?,?,?, 'person',?,'person.created',? WHERE changes()=1")
            .bind(id(),familyId,actorUserId,personId,t)
        ]);
        if(!results[0]?.meta.changes)return fail(409,"person_create_unavailable","Your editing permission changed before this person could be created.");
        return json({data:{id:personId,familyId,displayName,lifeStatus:life,createdAt:t}},{status:201});
      } catch { return fail(400,"invalid_person","Person data violates the family or historical-date constraints."); }
    }
  }

  const importMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/import$/);
  if (importMatch && request.method === "POST") {
    const familyId=importMatch[1], role=await roleFor(env.DB,familyId,actorUserId);
    const familyAdmin=role==="owner"||role==="admin",platformImport=superAdmin&&!familyAdmin;
    if(!familyAdmin&&!platformImport)return fail(role?403:404,"forbidden","Only a family owner, admin or explicitly authorized Super Admin can import family records.");
    const input=await body(request);
    const previewOnly=input?.preview===true;
    if ((!previewOnly&&(input?.confirmed !== true || input?.confirmDeceasedRecords !== true)) || !Array.isArray(input.people))
      return fail(400,"confirmation_required","Preview the workbook or confirm the import and deceased records before proceeding.");
    const importReason=typeof input.reason==="string"?input.reason.trim():"";
    if(platformImport&&(importReason.length<12||importReason.length>500))return fail(400,"support_reason_required","Provide a clear import reason (12–500 characters).");
    if (input.people.length > 100) return fail(400,"import_too_large","Import exceeds the supported record limit.");

    // Validate the entire people collection before preparing any writes.
    const importKeys=new Set<string>();
    for (const raw of input.people) {
      if (!isObject(raw) || typeof raw.key!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.key) ||
          typeof raw.givenName!=="string" || !raw.givenName.trim()) {
        return fail(400,"invalid_import_person","Every imported person needs a key and given name.");
      }
      if (importKeys.has(raw.key)) return fail(400,"duplicate_import_person_key","Each imported person must have a unique key.");
      importKeys.add(raw.key);
      const given=raw.givenName.trim(), middle=textOrNull(raw.middleName), familyName=textOrNull(raw.familyName);
      if (given.length>120 || (middle&&middle.length>120) || (familyName&&familyName.length>120)) {
        return fail(400,"invalid_import_person","Imported name fields must be 120 characters or fewer.");
      }
    }

    let platformFamilyName:string|null=null;
    if(platformImport){
      const family=await env.DB.prepare("SELECT id,name FROM families WHERE id=?").bind(familyId).first<{id:string;name:string}>();
      if(!family)return fail(404,"family_not_found","Family not found.");
      platformFamilyName=family.name;
    }
    const importPeople=input.people as JsonObject[];
    const importedIds=importPeople.map(person=>String(person.key));
    const existingIds=await env.DB.prepare("SELECT id,family_id FROM persons WHERE id IN ("+importedIds.map(()=>"?").join(",")+")").bind(...importedIds).all<{id:string;family_id:string}>();
    const existingById=new Map(existingIds.results.map(person=>[person.id,person.family_id]));
    const existingRelationships=await env.DB.prepare("SELECT id,from_person_id,to_person_id,relationship_type FROM relationships WHERE family_id=?").bind(familyId).all<{id:string;from_person_id:string;to_person_id:string;relationship_type:string}>();
    const keyToId=new Map<string,string>(), created:string[]=[], matched:string[]=[], updated:string[]=[];
    const t=now();
    const importAuthSql=platformImport
      ? "EXISTS (SELECT 1 FROM platform_super_admins actor WHERE actor.user_id=?)"
      : "EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))";
    const importAuthBindings=platformImport?[actorUserId]:[familyId,actorUserId];
    const importWrites: D1PreparedStatement[]=[];
    const guard=env.DB.prepare("UPDATE families SET updated_at=updated_at WHERE id=? AND "+importAuthSql).bind(familyId,...importAuthBindings);

    if(platformImport){
      importWrites.push(env.DB.prepare("INSERT INTO platform_audit_logs(id,actor_user_id,action,target_type,target_id,reason,metadata,created_at) SELECT ?,?,'family.import','family',?,?,?,? WHERE EXISTS (SELECT 1 FROM platform_super_admins actor WHERE actor.user_id=?)")
        .bind(id(),actorUserId,familyId,importReason,JSON.stringify({familyName:platformFamilyName,peopleCount:input.people.length}),t,actorUserId));
    }

    const validDate=(value:string|null)=>{
      if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
      const [year,month,day]=value.split("-").map(Number);
      const parsed=new Date(Date.UTC(year,month-1,day));
      return parsed.getUTCFullYear()===year&&parsed.getUTCMonth()===month-1&&parsed.getUTCDate()===day;
    };
    const dateFields=(prefix:"birth"|"death",raw:JsonObject)=>{
      const kind=String(raw[prefix+"DateKind"]??"unknown");
      const exact=textOrNull(raw[prefix+"ExactDate"]);
      const year=yearOrNull(raw[prefix+"Year"]);
      const start=yearOrNull(raw[prefix+"RangeStartYear"]);
      const finish=yearOrNull(raw[prefix+"RangeEndYear"]);
      const original=textOrNull(raw[prefix+"OriginalText"]);
      if(!["exact","year","approximate_year","range","unknown"].includes(kind))throw new Error("invalid_date_precision");
      if((kind==="exact"&&(!validDate(exact)||year!==null||start!==null||finish!==null))||
        ((kind==="year"||kind==="approximate_year")&&(year===null||exact!==null||start!==null||finish!==null))||
        (kind==="range"&&(start===null||finish===null||start>finish||exact!==null||year!==null))||
        (kind==="unknown"&&(exact!==null||year!==null||start!==null||finish!==null)))throw new Error("invalid_date_value");
      return {kind,exact,year,start,finish,original};
    };

    for (const raw of importPeople) {
      const key=raw.key as string;
      const existingFamily=existingById.get(key);
      if(existingFamily&&existingFamily!==familyId)return fail(409,"foreign_person_id","The workbook contains a person ID that belongs to another family. No records were imported.");
      if(existingFamily===familyId){keyToId.set(key,key);matched.push(key);continue;}

      const given=(raw.givenName as string).trim(), middle=textOrNull(raw.middleName), familyName=textOrNull(raw.familyName);
      let birth:ReturnType<typeof dateFields>,death:ReturnType<typeof dateFields>;
      try{birth=dateFields("birth",raw);death=dateFields("death",raw);}catch{return fail(400,"invalid_import_date","Imported date precision and values must be consistent. No records were imported.");}
      const hasDeathRecord=raw.lifeStatus==="deceased"||death.kind!=="unknown";
      const life=hasDeathRecord?"deceased":"alive";
      const gender=["female","male","non_binary","unspecified"].includes(String(raw.gender))?String(raw.gender):"unspecified";
      const personId=key;
      const display=[given,middle,familyName].filter(Boolean).join(" ");
      const values=[
        personId,familyId,given,middle,familyName,display,gender,life,
        birth.kind,birth.exact,birth.year,birth.start,birth.finish,birth.original,
        textOrNull(raw.birthPlace),textOrNull(raw.birthCountry),
        death.kind,death.exact,death.year,death.start,death.finish,death.original,
        textOrNull(raw.biography),actorUserId,t,t
      ];
      const columns="id,family_id,given_name,middle_name,family_name,display_name,gender,life_status,birth_date_kind,birth_exact_date,birth_year,birth_range_start_year,birth_range_end_year,birth_original_text,birth_place,birth_country,death_date_kind,death_exact_date,death_year,death_range_start_year,death_range_end_year,death_original_text,biography,created_by_user_id,created_at,updated_at";
      const placeholders=values.map(()=>"?").join(",");
      importWrites.push(env.DB.prepare("INSERT INTO persons("+columns+") SELECT "+placeholders+" WHERE "+importAuthSql).bind(...values,...importAuthBindings));
      importWrites.push(env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,?,?,? WHERE changes()=1")
        .bind(id(),familyId,actorUserId,personId,"person.imported",JSON.stringify({source:"family-tree.xlsx",lifeStatus:life}),t));
      if(death.kind!=="unknown")importWrites.push(env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.marked_deceased',?,? WHERE changes()=1")
        .bind(id(),familyId,actorUserId,personId,JSON.stringify({source:"family-tree.xlsx",deathDateKind:death.kind}),t));
      keyToId.set(key,personId);created.push(personId);
    }

    const sourceKeys=new Map<string,string>();
    for(const raw of importPeople)sourceKeys.set(raw.key as string,raw.key as string);
    const relationshipInputs:JsonObject[]=[];
    const edgeSeen=new Set<string>();
    for (const raw of (Array.isArray(input.relationships)?input.relationships:[])) {
      if (isObject(raw) && typeof raw.from==="string" && typeof raw.to==="string" && typeof raw.type==="string") {
        const k=raw.from+"|"+raw.to+"|"+raw.type;
        if(!edgeSeen.has(k)){edgeSeen.add(k);relationshipInputs.push(raw);}
      }
    }
    for (const raw of importPeople) {
      const key=raw.key as string;
      if (Array.isArray(raw.parents)) for (const parent of raw.parents) if (typeof parent==="string") {
        const from=sourceKeys.get(parent);
        if(from&&from!==key){const k=from+"|"+key+"|biological_parent";if(!edgeSeen.has(k)){edgeSeen.add(k);relationshipInputs.push({from,to:key,type:"biological_parent"});}}
      }
      if (Array.isArray(raw.partners)) for (const partner of raw.partners) if (typeof partner==="string") {
        const to=sourceKeys.get(partner);
        if(to&&to!==key){const pair=[key,to].sort(),k=pair[0]+"|"+pair[1]+"|spouse";if(!edgeSeen.has(k)){edgeSeen.add(k);relationshipInputs.push({from:pair[0],to:pair[1],type:"spouse"});}}
      }
    }
    if(relationshipInputs.length>250)return fail(400,"import_too_large","Import exceeds the supported relationship limit of 250.");

    let relationshipsSkipped=0;
    const skippedByReason:Record<string,number>={};
    const skippedRelationshipDetails:Array<{from:string;to:string;type:string;reason:string}>=[];
    const skipRelationship=(raw:JsonObject,reason:string)=>{
      relationshipsSkipped++;skippedByReason[reason]=(skippedByReason[reason]??0)+1;
      skippedRelationshipDetails.push({from:String(raw.from??""),to:String(raw.to??""),type:String(raw.type??""),reason});
    };
    const relationshipKey=(from:string,to:string,type:string)=>type==="spouse"
      ? [...[from,to].sort(),type].join("|")
      : [from,to,type].join("|");
    const knownRelationshipKeys=new Set<string>();
    const parentGraph=new Map<string,Set<string>>();
    const addParentEdge=(from:string,to:string)=>{
      if(!parentGraph.has(from))parentGraph.set(from,new Set());
      parentGraph.get(from)!.add(to);
    };
    for(const relation of existingRelationships.results){
      knownRelationshipKeys.add(relationshipKey(relation.from_person_id,relation.to_person_id,relation.relationship_type));
      if(parentTypes.includes(relation.relationship_type))addParentEdge(relation.from_person_id,relation.to_person_id);
    }
    const hasPath=(from:string,to:string):boolean=>{
      const visited=new Set<string>(),stack=[from];
      while(stack.length){
        const current=stack.pop()!;
        if(current===to)return true;
        if(visited.has(current))continue;
        visited.add(current);
        for(const next of parentGraph.get(current)??[])stack.push(next);
      }
      return false;
    };
    const relationshipResultIndexes:Array<{index:number;raw:JsonObject}>=[];
    for (const raw of relationshipInputs) {
      if (typeof raw.from!=="string"||typeof raw.to!=="string"||!relationshipTypes.includes(String(raw.type))) {
        skipRelationship(raw,"unsupported_or_malformed");continue;
      }
      const fromId=keyToId.get(raw.from),toId=keyToId.get(raw.to),type=String(raw.type);
      if (!fromId||!toId) { skipRelationship(raw,"person_key_not_resolved");continue; }
      if (fromId===toId) { skipRelationship(raw,"self_relationship_after_matching");continue; }
      const key=relationshipKey(fromId,toId,type);
      if(knownRelationshipKeys.has(key)){skipRelationship(raw,"already_exists");continue;}
      if(parentTypes.includes(type)&&hasPath(toId,fromId)){skipRelationship(raw,"would_create_ancestry_cycle");continue;}
      knownRelationshipKeys.add(key);
      if(parentTypes.includes(type))addParentEdge(fromId,toId);
      const rid=id();
      const duplicateSql=type==="spouse"
        ? "NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.relationship_type='spouse' AND ((r.from_person_id=? AND r.to_person_id=?) OR (r.from_person_id=? AND r.to_person_id=?)))"
        : "NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.from_person_id=? AND r.to_person_id=? AND r.relationship_type=?)";
      const duplicateBindings=type==="spouse"?[familyId,fromId,toId,toId,fromId]:[familyId,fromId,toId,type];
      const cycleSql=parentTypes.includes(type)
        ? " AND NOT EXISTS (WITH RECURSIVE descendants(person_id) AS (SELECT to_person_id FROM relationships WHERE family_id=? AND from_person_id=? AND relationship_type IN ('biological_parent','adoptive_parent','step_parent') UNION SELECT r.to_person_id FROM relationships r JOIN descendants d ON r.from_person_id=d.person_id WHERE r.family_id=? AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent')) SELECT 1 FROM descendants WHERE person_id=?)"
        : "";
      const cycleBindings=parentTypes.includes(type)?[familyId,toId,familyId,fromId]:[];
      const insertSql="INSERT INTO relationships(id,family_id,from_person_id,to_person_id,relationship_type,created_by_user_id,created_at) SELECT ?,?,?,?,?,?,? WHERE "+importAuthSql+" AND EXISTS (SELECT 1 FROM persons a JOIN persons b ON b.family_id=a.family_id WHERE a.id=? AND b.id=? AND a.family_id=?) AND "+duplicateSql+cycleSql;
      const resultIndex=importWrites.length+1;
      importWrites.push(env.DB.prepare(insertSql).bind(rid,familyId,fromId,toId,type,actorUserId,t,...importAuthBindings,fromId,toId,familyId,...duplicateBindings,...cycleBindings));
      importWrites.push(env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,created_at) SELECT ?,?,?, 'relationship',?,'relationship.imported',? WHERE changes()=1")
        .bind(id(),familyId,actorUserId,rid,t));
      relationshipResultIndexes.push({index:resultIndex,raw});
    }

    if(importWrites.length+1>900)return fail(400,"import_too_large","Import contains too many records or relationships for one atomic operation.");
    if(previewOnly)return json({data:{peopleCreated:created.length,peopleMatched:matched.length,peopleUpdated:updated.length,relationshipsToAdd:relationshipResultIndexes.length,relationshipsConsidered:relationshipInputs.length,relationshipsSkipped,relationshipsSkippedByReason:skippedByReason,skippedRelationshipDetails}});
    const statements=[guard,...importWrites];
    try{
      const results=await env.DB.batch(statements);
      if(!results[0]?.meta.changes)return fail(409,"import_unavailable","Your import permissions or the family changed before the import could be applied.");
      let relationshipsCreated=0;
      for(const entry of relationshipResultIndexes){
        if(results[entry.index]?.meta.changes)relationshipsCreated++;
        else skipRelationship(entry.raw,"already_exists_or_no_longer_available");
      }
      return json({data:{peopleCreated:created.length,peopleMatched:matched.length,peopleUpdated:updated.length,relationshipsConsidered:relationshipInputs.length,relationshipsCreated,relationshipsSkipped,relationshipsSkippedByReason:skippedByReason,skippedRelationshipDetails}});
    }catch{
      return fail(409,"import_failed","The import could not be completed. No imported family records or audit entries were committed.");
    }
  }

  const personUpdateMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people\/([^/]+)$/);
  if (personUpdateMatch && request.method === "PUT") {
    const familyId=personUpdateMatch[1], personId=personUpdateMatch[2], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    const relativeEdit=await canEditPersonAsClaimedRelative(env.DB,familyId,personId,actorUserId);
    if (!["owner","admin","editor"].includes(role) && !relativeEdit) return fail(403,"forbidden","You can edit only your own profile and your first-degree relatives.");
    const input=await body(request);
    if (!input) return fail(400,"invalid_person","Provide the profile fields to update.");
    const current=await env.DB.prepare("SELECT life_status FROM persons WHERE id=? AND family_id=?").bind(personId,familyId).first<{life_status:string}>();
    if (!current) return fail(404,"person_not_found","Family member not found.");
    if (current.life_status === "deceased") return fail(409,"person_immutable","Deceased profiles are read-only. Relationships can still be corrected.");
    const given=textOrNull(input.givenName), middle=textOrNull(input.middleName), family=textOrNull(input.familyName);
    const gender=typeof input.gender==="string"?input.gender:"unspecified";
    const allowed=["exact","year","approximate_year","range","unknown"];
    const birthKind=typeof input.birthDateKind==="string"?input.birthDateKind:"unknown";
    if (!given || given.length>120 || (middle&&middle.length>120) || (family&&family.length>120))
      return fail(400,"invalid_name","Given name is required; each name field must be 120 characters or fewer.");
    if (!["female","male","non_binary","unspecified"].includes(gender)) return fail(400,"invalid_gender","Choose a supported gender value.");
    if (!allowed.includes(birthKind)) return fail(400,"invalid_date_precision","Unsupported birth-date precision.");
    const exact=textOrNull(input.birthExactDate), year=yearOrNull(input.birthYear);
    const start=yearOrNull(input.birthRangeStartYear), end=yearOrNull(input.birthRangeEndYear);
    const original=textOrNull(input.birthOriginalText);
    const validExact=(v:string|null)=>{if(!v||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split("-").map(Number);const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;};
    if ((birthKind==="exact"&&!validExact(exact)) || ((birthKind==="year"||birthKind==="approximate_year")&&!year) || (birthKind==="range"&&(!start||!end||start>end)) || (birthKind==="unknown"&&(exact||year||start||end)))
      return fail(400,"invalid_birth_date","Provide a valid value matching the selected birth-date precision.");
    const t=now(), display=[given,middle,family].filter(Boolean).join(" ");
    try {
      const auditId=id(),notificationId=id();
      const results=await env.DB.batch([
        env.DB.prepare(`UPDATE persons SET given_name=?,middle_name=?,family_name=?,display_name=?,gender=?,
          birth_date_kind=?,birth_exact_date=?,birth_year=?,birth_range_start_year=?,birth_range_end_year=?,birth_original_text=?,birth_place=?,birth_country=?,
          biography=?,updated_at=? WHERE id=? AND family_id=? AND life_status='alive'
          AND (EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin','editor')) OR EXISTS (SELECT 1 FROM person_identity_links own WHERE own.family_id=? AND own.user_id=? AND (own.person_id=? OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=own.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=?) OR (r.to_person_id=own.person_id AND r.from_person_id=?))))))`).bind(
          given,middle,family,display,gender,birthKind,birthKind==="exact"?exact:null,
          (birthKind==="year"||birthKind==="approximate_year")?year:null,birthKind==="range"?start:null,
          birthKind==="range"?end:null,original,textOrNull(input.birthPlace),textOrNull(input.birthCountry),textOrNull(input.biography),t,personId,familyId,
          familyId,actorUserId,familyId,actorUserId,personId,personId,personId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.updated',?,? WHERE changes()=1")
          .bind(auditId,familyId,actorUserId,personId,JSON.stringify({fields:["name","gender","birth_date","birth_place","birth_country","biography"],editScope:["owner","admin","editor"].includes(role)?"family_editor":"first_degree_relative"}),t),
        env.DB.prepare("INSERT INTO profile_change_notifications(id,family_id,person_id,recipient_user_id,actor_user_id,event_type,created_at) SELECT ?,?,?,l.user_id,?,'profile_updated',? FROM person_identity_links l WHERE l.family_id=? AND l.person_id=? AND l.user_id<>? AND EXISTS (SELECT 1 FROM audit_logs WHERE id=?)")
          .bind(notificationId,familyId,personId,actorUserId,t,familyId,personId,actorUserId,auditId),
      ]);
      if(!results[0]?.meta.changes)return fail(409,"person_update_unavailable","This profile changed or your editing permission is no longer available.");
      return json({data:{id:personId,displayName:display,updatedAt:t}});
    } catch { return fail(409,"person_immutable","This profile could not be changed. It may have been marked deceased."); }
  }

  const personDeleteMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people\/([^/]+)$/);
  if (personDeleteMatch && request.method === "DELETE") {
    const familyId=personDeleteMatch[1], personId=personDeleteMatch[2], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (role !== "owner" && role !== "admin") return fail(403,"forbidden","Only a family owner or admin can delete a person.");
    const input=await body(request);
    if (input?.confirmed !== true) return fail(400,"confirmation_required","Explicit confirmation is required.");
    const current=await env.DB.prepare("SELECT display_name,life_status FROM persons WHERE id=? AND family_id=?").bind(personId,familyId).first<{display_name:string|null,life_status:string}>();
    if (!current) return fail(404,"person_not_found","Family member not found.");
    if (current.life_status === "deceased") return fail(409,"person_immutable","Deceased profiles cannot be deleted.");
    const dependencies=await env.DB.prepare("SELECT (SELECT COUNT(*) FROM media WHERE person_id=? AND family_id=? AND media_type<>'person_portrait') AS media_count,(SELECT COUNT(*) FROM tree_layouts WHERE focus_person_id=? AND family_id=?) AS layout_count,(SELECT COUNT(*) FROM share_links WHERE focus_person_id=? AND family_id=?) AS share_count,(SELECT COUNT(*) FROM family_bridges WHERE (family_a_id=? AND (anchor_a_person_id=? OR connector_a_person_id=?)) OR (family_b_id=? AND (anchor_b_person_id=? OR connector_b_person_id=?))) AS bridge_count").bind(personId,familyId,personId,familyId,personId,familyId,familyId,personId,personId,familyId,personId,personId).first<{media_count:number,layout_count:number,share_count:number,bridge_count:number}>();
    if (dependencies && (dependencies.media_count||dependencies.layout_count||dependencies.share_count||dependencies.bridge_count)) return fail(409,"person_has_dependencies","This person is referenced by other media, saved layouts, branch share links or a family bridge. A person referenced by a retained family bridge cannot be deleted, so the connection history remains intact.");
    const portraits=await env.DB.prepare("SELECT object_key FROM media WHERE person_id=? AND family_id=? AND media_type='person_portrait'").bind(personId,familyId).all<{object_key:string}>();
    const t=now();
    try {
      const results=await env.DB.batch([
        env.DB.prepare("DELETE FROM media WHERE person_id=? AND family_id=? AND media_type='person_portrait' AND EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=? AND p.life_status='alive') AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(personId,familyId,personId,familyId,familyId,actorUserId),
        ...(portraits.results??[]).map(item=>env.DB.prepare("INSERT OR IGNORE INTO person_photo_cleanup(object_key,created_at) SELECT ?,? WHERE changes()=1").bind(item.object_key,t)),
        env.DB.prepare("DELETE FROM persons WHERE id=? AND family_id=? AND life_status='alive' AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(personId,familyId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.deleted',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,personId,JSON.stringify({displayName:current.display_name,relationships:"cascade_deleted",portraitObjectsQueued:portraits.results?.length??0}),t)
      ]);
      if(!results[(portraits.results?.length??0)+1]?.meta.changes)return fail(409,"person_delete_unavailable","This person changed or your deletion permission is no longer available.");
      if(env.PERSON_PHOTOS)await cleanupQueuedPersonPhotoObjects(env.DB,env.PERSON_PHOTOS,50).catch(()=>0);
      const photoCleanupPending=await countPendingPersonPhotoCleanup(env.DB,`families/${familyId}/persons/${personId}/portraits/`).catch(()=>portraits.results?.length??0);
      return json({data:{id:personId,deleted:true,relationshipsDeleted:"all",photoCleanupPending}});
    } catch { return fail(409,"person_delete_failed","This person could not be deleted. No records were removed."); }
  }

  const restoreMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people\/([^/]+)\/restore$/);
  if (restoreMatch && request.method === "POST") {
    const familyId=restoreMatch[1], personId=restoreMatch[2], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (role !== "owner" && role !== "admin") return fail(403,"forbidden","Only a family owner or admin can restore a profile.");
    const input=await body(request);
    if (input?.confirmed !== true) return fail(400,"confirmation_required","Explicit confirmation is required.");
    const t=now();
    try {
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE persons SET life_status='alive',death_date_kind='unknown',death_exact_date=NULL,death_year=NULL,death_range_start_year=NULL,death_range_end_year=NULL,death_original_text=NULL,updated_at=? WHERE id=? AND family_id=? AND life_status='deceased' AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))").bind(t,personId,familyId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.restored_to_alive',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,personId,JSON.stringify({reason:textOrNull(input.reason)}),t)
      ]);
      if(!results[0]?.meta.changes)return fail(409,"person_not_restorable","Person not found, already living, or your permission is no longer available.");
      return json({data:{id:personId,lifeStatus:"alive",updatedAt:t}});
    } catch { return fail(409,"person_restore_failed","This profile could not be restored."); }
  }

  const deceasedMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/people\/([^/]+)\/deceased$/);
  if (deceasedMatch && request.method === "POST") {
    const familyId=deceasedMatch[1], personId=deceasedMatch[2], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (role !== "owner" && role !== "admin") return fail(403,"forbidden","Only a family owner or admin can mark someone deceased.");
    const input=await body(request);
    if (input?.confirmed !== true) return fail(400,"confirmation_required","Explicit confirmation is required.");
    const allowed=["exact","year","approximate_year","range","unknown"];
    const deathKind=typeof input.deathDateKind==="string"?input.deathDateKind:"unknown";
    if (!allowed.includes(deathKind)) return fail(400,"invalid_date_precision","Unsupported death-date precision.");
    const exact=textOrNull(input.deathExactDate), year=yearOrNull(input.deathYear);
    const start=yearOrNull(input.deathRangeStartYear), end=yearOrNull(input.deathRangeEndYear);
    const original=textOrNull(input.deathOriginalText);
    if ((deathKind==="exact" && !exact) || ((deathKind==="year"||deathKind==="approximate_year")&&!year) || (deathKind==="range"&&(!start||!end||start>end)) || (deathKind==="unknown"&&(exact||year||start||end))) return fail(400,"invalid_death_date","Provide a valid date value matching the selected precision.");
    const t=now();
    try {
      const results=await env.DB.batch([
        env.DB.prepare(`UPDATE persons SET life_status='deceased',death_date_kind=?,death_exact_date=?,death_year=?,death_range_start_year=?,death_range_end_year=?,death_original_text=?,updated_at=? WHERE id=? AND family_id=? AND life_status='alive' AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin'))`).bind(deathKind,deathKind==="exact"?exact:null,(deathKind==="year"||deathKind==="approximate_year")?year:null,deathKind==="range"?start:null,deathKind==="range"?end:null,original,t,personId,familyId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.marked_deceased',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,personId,JSON.stringify({deathDateKind:deathKind}),t)
      ]);
      if(!results[0]?.meta.changes)return fail(409,"person_not_markable","Person not found, already deceased, or your permission is no longer available.");
      return json({data:{id:personId,lifeStatus:"deceased",deathDateKind:deathKind,updatedAt:t}});
    } catch { return fail(409,"person_immutable","This person's profile cannot be changed."); }
  }

  const relationshipItemMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/relationships\/([^/]+)$/);
  if (relationshipItemMatch && (request.method === "PUT" || request.method === "DELETE")) {
    const familyId=relationshipItemMatch[1], relationshipId=relationshipItemMatch[2], role=await roleFor(env.DB,familyId,actorUserId);
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (role === "viewer") return fail(403,"forbidden","Viewer access cannot change relationships.");
    const current=await env.DB.prepare("SELECT id,from_person_id,to_person_id,relationship_type FROM relationships WHERE id=? AND family_id=?").bind(relationshipId,familyId).first<{id:string;from_person_id:string;to_person_id:string;relationship_type:string}>();
    if (!current) return fail(404,"relationship_not_found","Relationship not found.");
    const t=now();
    if (request.method === "DELETE") {
      const results=await env.DB.batch([
        env.DB.prepare("DELETE FROM relationships WHERE id=? AND family_id=? AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin','editor'))").bind(relationshipId,familyId,familyId,actorUserId),
        env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'relationship',?,'relationship.deleted',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,relationshipId,JSON.stringify({from:current.from_person_id,to:current.to_person_id,type:current.relationship_type}),t)
      ]);
      if(!results[0]?.meta.changes)return fail(409,"relationship_change_unavailable","This relationship changed or your editing permission is no longer available.");
      return json({data:{id:relationshipId,deleted:true}});
    }
    const input=await body(request);
    const fromId=textOrNull(input?.fromPersonId),toId=textOrNull(input?.toPersonId),type=textOrNull(input?.relationshipType);
    if (!fromId||!toId||!type||!relationshipTypes.includes(type)) return fail(400,"invalid_relationship","Provide two people and a supported relationship type.");
    if(fromId===toId)return fail(400,"self_relationship","A person cannot have a relationship with themselves.");
    const people=await env.DB.prepare("SELECT id FROM persons WHERE family_id=? AND id IN (?,?)").bind(familyId,fromId,toId).all<{id:string}>();
    if(people.results.length!==2)return fail(400,"person_not_in_family","Both people must belong to this family.");
    const duplicate=type==="spouse"
      ? await env.DB.prepare("SELECT id FROM relationships WHERE family_id=? AND relationship_type='spouse' AND id<>? AND ((from_person_id=? AND to_person_id=?) OR (from_person_id=? AND to_person_id=?)) LIMIT 1").bind(familyId,relationshipId,fromId,toId,toId,fromId).first()
      : await env.DB.prepare("SELECT id FROM relationships WHERE family_id=? AND from_person_id=? AND to_person_id=? AND relationship_type=? AND id<>? LIMIT 1").bind(familyId,fromId,toId,type,relationshipId).first();
    if(duplicate)return fail(409,"duplicate_relationship","This relationship already exists.");
    if(parentTypes.includes(type)){
      const cycle=await env.DB.prepare(`WITH RECURSIVE descendants(person_id) AS (SELECT to_person_id FROM relationships WHERE family_id=? AND from_person_id=? AND relationship_type IN ('biological_parent','adoptive_parent','step_parent') AND id<>? UNION SELECT r.to_person_id FROM relationships r JOIN descendants d ON r.from_person_id=d.person_id WHERE r.family_id=? AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent') AND r.id<>?) SELECT 1 FROM descendants WHERE person_id=? LIMIT 1`).bind(familyId,toId,relationshipId,familyId,relationshipId,fromId).first();
      if(cycle)return fail(409,"relationship_cycle","This parent-child relationship would create an ancestry cycle.");
    }
    const duplicateWriteSql=type==="spouse"
      ? " AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.relationship_type='spouse' AND r.id<>? AND ((r.from_person_id=? AND r.to_person_id=?) OR (r.from_person_id=? AND r.to_person_id=?)))"
      : " AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.from_person_id=? AND r.to_person_id=? AND r.relationship_type=? AND r.id<>?)";
    const duplicateWriteBindings=type==="spouse"
      ? [familyId,relationshipId,fromId,toId,toId,fromId]
      : [familyId,fromId,toId,type,relationshipId];
    const cycleWriteSql=parentTypes.includes(type)
      ? " AND NOT EXISTS (WITH RECURSIVE descendants(person_id) AS (SELECT to_person_id FROM relationships WHERE family_id=? AND from_person_id=? AND relationship_type IN ('biological_parent','adoptive_parent','step_parent') AND id<>? UNION SELECT r.to_person_id FROM relationships r JOIN descendants d ON r.from_person_id=d.person_id WHERE r.family_id=? AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent') AND r.id<>?) SELECT 1 FROM descendants WHERE person_id=?)"
      : "";
    const cycleWriteBindings=parentTypes.includes(type)?[familyId,toId,relationshipId,familyId,relationshipId,fromId]:[];
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE relationships SET from_person_id=?,to_person_id=?,relationship_type=? WHERE id=? AND family_id=? AND EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin','editor')) AND EXISTS (SELECT 1 FROM persons a JOIN persons b ON b.family_id=a.family_id WHERE a.id=? AND b.id=? AND a.family_id=?)"+duplicateWriteSql+cycleWriteSql).bind(fromId,toId,type,relationshipId,familyId,familyId,actorUserId,fromId,toId,familyId,...duplicateWriteBindings,...cycleWriteBindings),
      env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'relationship',?,'relationship.updated',?,? WHERE changes()=1").bind(id(),familyId,actorUserId,relationshipId,JSON.stringify({from:fromId,to:toId,type}),t)
    ]);
    if(!results[0]?.meta.changes)return fail(409,"relationship_change_unavailable","This relationship changed or your editing permission is no longer available.");
    return json({data:{id:relationshipId,fromPersonId:fromId,toPersonId:toId,relationshipType:type,updatedAt:t}});
  }

  const relationshipsMatch=url.pathname.match(/^\/v1\/families\/([^/]+)\/relationships$/);
  if (relationshipsMatch) {
    const familyId=relationshipsMatch[1], directRole=await roleFor(env.DB,familyId,actorUserId);
    const role=request.method==="GET" ? (await effectiveFamilyReadAccess(env.DB,familyId,actorUserId)).role : directRole;
    if (!role) return fail(404,"family_not_found","Family not found.");
    if (request.method === "GET") {
      const result=await env.DB.prepare(`SELECT r.id,r.from_person_id,r.to_person_id,r.relationship_type,r.metadata_json,r.created_at,
        a.display_name AS from_name,b.display_name AS to_name
        FROM relationships r JOIN persons a ON a.id=r.from_person_id AND a.family_id=r.family_id
        JOIN persons b ON b.id=r.to_person_id AND b.family_id=r.family_id
        WHERE r.family_id=? ORDER BY r.created_at`).bind(familyId).all();
      return json({data:result.results});
    }
    if (request.method === "POST") {
      if (role === "viewer") return fail(403,"forbidden","Viewer access cannot add relationships.");
      const input=await body(request);
      const fromId=textOrNull(input?.fromPersonId), toId=textOrNull(input?.toPersonId), type=textOrNull(input?.relationshipType);
      if (!fromId || !toId || !type || !relationshipTypes.includes(type))
        return fail(400,"invalid_relationship","Provide fromPersonId, toPersonId and a supported relationshipType.");
      if (fromId===toId) return fail(400,"self_relationship","A person cannot have a relationship with themselves.");
      const people=await env.DB.prepare("SELECT id FROM persons WHERE family_id=? AND id IN (?,?)").bind(familyId,fromId,toId).all<{id:string}>();
      if (people.results.length!==2) return fail(400,"person_not_in_family","Both people must belong to this family.");
      if (parentTypes.includes(type)) {
        const cycle=await env.DB.prepare(`WITH RECURSIVE descendants(person_id) AS (
          SELECT to_person_id FROM relationships WHERE family_id=? AND from_person_id=? AND relationship_type IN ('biological_parent','adoptive_parent','step_parent')
          UNION SELECT r.to_person_id FROM relationships r JOIN descendants d ON r.from_person_id=d.person_id
          WHERE r.family_id=? AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent')
        ) SELECT 1 AS found FROM descendants WHERE person_id=? LIMIT 1`).bind(familyId,toId,familyId,fromId).first();
        if (cycle) return fail(409,"relationship_cycle","This parent-child relationship would create an ancestry cycle.");
      }
      const relationshipId=id(), t=now();
      try {
        const duplicateWriteSql=type==="spouse"
          ? " AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.relationship_type='spouse' AND ((r.from_person_id=? AND r.to_person_id=?) OR (r.from_person_id=? AND r.to_person_id=?)))"
          : " AND NOT EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=? AND r.from_person_id=? AND r.to_person_id=? AND r.relationship_type=?)";
        const duplicateWriteBindings=type==="spouse"?[familyId,fromId,toId,toId,fromId]:[familyId,fromId,toId,type];
        const cycleWriteSql=parentTypes.includes(type)
          ? " AND NOT EXISTS (WITH RECURSIVE descendants(person_id) AS (SELECT to_person_id FROM relationships WHERE family_id=? AND from_person_id=? AND relationship_type IN ('biological_parent','adoptive_parent','step_parent') UNION SELECT r.to_person_id FROM relationships r JOIN descendants d ON r.from_person_id=d.person_id WHERE r.family_id=? AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent')) SELECT 1 FROM descendants WHERE person_id=?)"
          : "";
        const cycleWriteBindings=parentTypes.includes(type)?[familyId,toId,familyId,fromId]:[];
        const results=await env.DB.batch([
          env.DB.prepare("INSERT INTO relationships(id,family_id,from_person_id,to_person_id,relationship_type,created_by_user_id,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM family_members actor WHERE actor.family_id=? AND actor.user_id=? AND actor.role IN ('owner','admin','editor')) AND EXISTS (SELECT 1 FROM persons a JOIN persons b ON b.family_id=a.family_id WHERE a.id=? AND b.id=? AND a.family_id=?)"+duplicateWriteSql+cycleWriteSql).bind(relationshipId,familyId,fromId,toId,type,actorUserId,t,familyId,actorUserId,fromId,toId,familyId,...duplicateWriteBindings,...cycleWriteBindings),
          env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,created_at) SELECT ?,?,?, 'relationship',?,'relationship.created',? WHERE changes()=1").bind(id(),familyId,actorUserId,relationshipId,t)
        ]);
        if(!results[0]?.meta.changes)return fail(409,"relationship_create_unavailable","Your editing permission or the selected family members changed before this relationship could be saved.");
        return json({data:{id:relationshipId,familyId,fromPersonId:fromId,toPersonId:toId,relationshipType:type,createdAt:t}},{status:201});
      } catch { return fail(409,"duplicate_relationship","This relationship already exists or violates a database constraint."); }
    }
  }
  return fail(404,"not_found","Route not found.");
}

export default {
  async scheduled(controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    const startedAt = new Date().toISOString();
    const auditLogsDeleted = await pruneExpiredAuditLogs(env.DB);
    const photoObjectsDeleted = env.PERSON_PHOTOS
      ? await cleanupQueuedPersonPhotoObjects(env.DB, env.PERSON_PHOTOS, 100)
      : 0;
    console.info(JSON.stringify({
      event: "scheduled_cleanup_completed",
      environment: env.APP_ENV,
      scheduledTime: new Date(controller.scheduledTime).toISOString(),
      cron: controller.cron,
      startedAt,
      completedAt: new Date().toISOString(),
      auditLogsDeleted,
      photoObjectsDeleted,
    }));
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") ?? "";
    const defaultOrigins=env.APP_ENV==="development"?[
      "https://vansvriksh-web-dev.pages.dev",
      "https://vansvriksh.vtrrk.in",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]:[];
    const allowedOrigins=new Set((env.ALLOWED_ORIGINS??defaultOrigins.join(",")).split(",").map(value=>value.trim()).filter(Boolean));
    const corsHeaders: Record<string, string> = {
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    };
    if (allowedOrigins.has(origin)) corsHeaders["Access-Control-Allow-Origin"] = origin;
    if (origin && !allowedOrigins.has(origin) && ["POST","PUT","DELETE"].includes(request.method)) return fail(403,"origin_not_allowed","This browser origin is not allowed to modify family data.");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });

    let response: Response;
    let requestId: string | null = null;
    if (request.method === "GET" && url.pathname === "/health") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS ok").first<{ok:number}>();
        response = json({status:"ok",service:"family-tree-api",environment:env.APP_ENV,database:result?.ok===1?"connected":"unavailable"});
      } catch {
        requestId = reportOperationalError(request.method, "health");
        response = json({status:"degraded",service:"family-tree-api",environment:env.APP_ENV,database:"unavailable"},{status:503});
      }
    } else if (url.pathname.startsWith("/v1/")) {
      try { response = await api(request,env,url); }
      catch {
        requestId = reportOperationalError(request.method, "api");
        response = fail(500,"internal_error","The request could not be completed.");
      }
    } else {
      response = fail(404,"not_found","Route not found.");
    }
    const headers = new Headers(response.headers);
    for (const [key,value] of Object.entries(corsHeaders)) headers.set(key,value);
    if (requestId) headers.set("x-request-id", requestId);
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
