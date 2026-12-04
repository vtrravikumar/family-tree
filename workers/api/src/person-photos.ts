const MAX_PERSON_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = {
  "image/jpeg": { extension: "jpg", signature: (b: Uint8Array) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { extension: "png", signature: (b: Uint8Array) => b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a && !containsBytes(b, [0x61,0x63,0x54,0x4c]) },
  "image/webp": { extension: "webp", signature: (b: Uint8Array) => b.length >= 21 && ascii(b,0,4)==="RIFF" && ascii(b,8,4)==="WEBP" && !(ascii(b,12,4)==="VP8X" && (b[20] & 0x02) !== 0) },
} as const;

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start,start+length));
}
function containsBytes(bytes: Uint8Array, needle: number[]): boolean {
  for(let i=8;i<=bytes.length-needle.length;i++){
    if(needle.every((value,index)=>bytes[i+index]===value))return true;
  }
  return false;
}
const response = (data: unknown, status=200) => Response.json(data,{status,headers:{
  "cache-control":"no-store","x-content-type-options":"nosniff","content-type":"application/json; charset=utf-8"
}});
const error = (status:number,code:string,message:string) => response({error:{code,message}},status);
const uuid = () => crypto.randomUUID();

export interface PersonPhotoEnv {
  DB: D1Database;
  PERSON_PHOTOS?: R2Bucket;
}

function isApprovedGooglePhotoUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !/^lh\d+\.googleusercontent\.com$/i.test(url.hostname) || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

async function readPhotoBody(response: Response): Promise<Uint8Array | null> {
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > MAX_PERSON_PHOTO_BYTES) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_PERSON_PHOTO_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function linkedGooglePhoto(urlValue: string | null): Promise<Response> {
  let url = urlValue ? isApprovedGooglePhotoUrl(urlValue) : null;
  if (!url) return error(404, "photo_not_found", "This person has no available portrait.");
  for (let redirects = 0; redirects <= 3; redirects++) {
    const upstream = await fetch(url, { redirect: "manual", headers: { Accept: "image/jpeg,image/png,image/webp" } });
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get("location");
      if (!location || redirects === 3) return error(502, "photo_unavailable", "This profile photo is temporarily unavailable.");
      const nextUrl = isApprovedGooglePhotoUrl(new URL(location, url).toString());
      if (!nextUrl) return error(502, "photo_unavailable", "This profile photo is temporarily unavailable.");
      url = nextUrl;
      continue;
    }
    if (!upstream.ok) return error(404, "photo_not_found", "This person has no available portrait.");
    const contentType = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!(contentType in PHOTO_TYPES)) return error(415, "unsupported_photo_type", "This profile photo format is not supported.");
    const bytes = await readPhotoBody(upstream);
    if (!bytes) return error(413, "photo_too_large", "This profile photo is too large to include.");
    return new Response(bytes, { headers: {
      "content-type": contentType, "content-length": String(bytes.byteLength),
      "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox"
    } });
  }
  return error(502, "photo_unavailable", "This profile photo is temporarily unavailable.");
}

export async function handlePersonPhoto(
  request: Request, env: PersonPhotoEnv, familyId: string, personId: string, actorUserId: string, role: string | null, canEditRelative=false
): Promise<Response> {
  if(!role)return error(404,"family_not_found","Family not found.");
  const person=await env.DB.prepare("SELECT id,life_status FROM persons WHERE id=? AND family_id=?")
    .bind(personId,familyId).first<{id:string;life_status:string}>();
  if(!person)return error(404,"person_not_found","That person does not belong to this family.");

  const canMutate=role==="owner"||role==="admin"||role==="editor"||canEditRelative;
  if(request.method==="GET" && new URL(request.url).pathname.endsWith("/photo/export-content")){
    const media=await env.DB.prepare("SELECT object_key,content_type,byte_size FROM media WHERE family_id=? AND person_id=? AND media_type='person_portrait' LIMIT 1")
      .bind(familyId,personId).first<{object_key:string;content_type:string;byte_size:number}>();
    if(media){
      if(!env.PERSON_PHOTOS)return error(503,"photo_storage_unavailable","Person photo storage is not configured.");
      const object=await env.PERSON_PHOTOS.get(media.object_key);
      if(!object)return error(404,"photo_not_found","This person portrait is unavailable.");
      return new Response(object.body,{headers:{"content-type":media.content_type,"content-length":String(media.byte_size),"cache-control":"private, no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; sandbox"}});
    }
    const linked=await env.DB.prepare("SELECT u.avatar_url FROM person_identity_links l JOIN users u ON u.id=l.user_id WHERE l.family_id=? AND l.person_id=? LIMIT 1")
      .bind(familyId,personId).first<{avatar_url:string|null}>();
    return linkedGooglePhoto(linked?.avatar_url??null);
  }
  if(request.method==="GET" && /\/photo\/content$/.test(new URL(request.url).pathname)){
    if(!env.PERSON_PHOTOS)return error(503,"photo_storage_unavailable","Person photo storage is not configured.");
    const media=await env.DB.prepare("SELECT id,object_key,content_type,byte_size FROM media WHERE family_id=? AND person_id=? AND media_type='person_portrait' LIMIT 1")
      .bind(familyId,personId).first<{id:string;object_key:string;content_type:string;byte_size:number}>();
    if(!media)return error(404,"photo_not_found","This person has no family portrait.");
    const object=await env.PERSON_PHOTOS.get(media.object_key);
    if(!object)return error(404,"photo_not_found","This person portrait is unavailable.");
    return new Response(object.body,{headers:{
      "content-type":media.content_type,"content-length":String(media.byte_size),
      "cache-control":"private, no-store","x-content-type-options":"nosniff",
      "content-security-policy":"default-src 'none'; sandbox"
    }});
  }

  if(request.method==="GET"){
    const [portrait,linked]=await Promise.all([
      env.DB.prepare("SELECT id,content_type,byte_size,created_at FROM media WHERE family_id=? AND person_id=? AND media_type='person_portrait' LIMIT 1")
        .bind(familyId,personId).first<{id:string;content_type:string;byte_size:number;created_at:string}>(),
      env.DB.prepare("SELECT u.avatar_url FROM person_identity_links l JOIN users u ON u.id=l.user_id WHERE l.family_id=? AND l.person_id=? LIMIT 1")
        .bind(familyId,personId).first<{avatar_url:string|null}>()
    ]);
    return response({data:{
      familyPortrait:portrait?{id:portrait.id,contentType:portrait.content_type,byteSize:portrait.byte_size,createdAt:portrait.created_at,url:`/v1/families/${familyId}/people/${personId}/photo/content`}:null,
      googlePhotoUrl:linked?.avatar_url??null,
      displaySource:portrait?"family":linked?.avatar_url?"google":"initials",
      canManage:canMutate && person.life_status!=="deceased",
      immutable:person.life_status==="deceased"
    }});
  }

  if(request.method==="POST"){
    if(!canMutate)return error(403,"forbidden","Only an Owner, Admin, Editor or a linked first-degree relative can manage this portrait.");
    if(person.life_status==="deceased")return error(409,"deceased_portrait_immutable","A deceased person's portrait cannot be changed.");
    if(!env.PERSON_PHOTOS)return error(503,"photo_storage_unavailable","Development person photo storage is not configured.");
    const contentLength=Number(request.headers.get("content-length")??0);
    if(contentLength>MAX_PERSON_PHOTO_BYTES+65536)return error(413,"photo_too_large","Portraits must be 5 MiB or smaller.");
    let form:FormData;
    try{form=await request.formData();}catch{return error(400,"invalid_photo_upload","Upload a JPEG, PNG or WebP image.");}
    const file=form.get("photo") as unknown as File|null;
    if(!file||typeof file==="string"||typeof file.arrayBuffer!=="function")return error(400,"photo_required","Choose a JPEG, PNG or WebP image.");
    if(file.size===0||file.size>MAX_PERSON_PHOTO_BYTES)return error(413,"photo_too_large","Portraits must be between 1 byte and 5 MiB.");
    const bytes=new Uint8Array(await file.arrayBuffer());
    const detected=Object.entries(PHOTO_TYPES).find(([type,rule])=>rule.signature(bytes)&&file.type===type);
    if(!detected)return error(415,"unsupported_photo_type","Only non-animated JPEG, PNG and WebP images are accepted.");
    const [contentType,rule]=detected;
    const old=await env.DB.prepare("SELECT id,object_key FROM media WHERE family_id=? AND person_id=? AND media_type='person_portrait' LIMIT 1")
      .bind(familyId,personId).first<{id:string;object_key:string}>();
    const mediaId=uuid(),objectKey=`families/${familyId}/persons/${personId}/portraits/${uuid()}`,createdAt=new Date().toISOString();
    let dbCommitted=false;
    try{
      await env.PERSON_PHOTOS.put(objectKey,bytes,{httpMetadata:{contentType,cacheControl:"private, no-store"},customMetadata:{mediaId}});
      if(old){
        const updated=await env.DB.batch([
          env.DB.prepare("UPDATE media SET object_key=?,content_type=?,byte_size=?,metadata_json=?,uploaded_by_user_id=?,created_at=? WHERE id=? AND family_id=? AND person_id=? AND EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=? AND p.life_status='alive') AND (EXISTS (SELECT 1 FROM family_members fm WHERE fm.family_id=? AND fm.user_id=? AND fm.role IN ('owner','admin','editor')) OR EXISTS (SELECT 1 FROM person_identity_links own WHERE own.family_id=? AND own.user_id=? AND (own.person_id=? OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=own.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=?) OR (r.to_person_id=own.person_id AND r.from_person_id=?))))))")
            .bind(objectKey,contentType,bytes.byteLength,JSON.stringify({extension:rule.extension}),actorUserId,createdAt,old.id,familyId,personId,personId,familyId,familyId,actorUserId,familyId,actorUserId,personId,personId,personId),
          env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?, 'person.portrait_replaced', ?, ? WHERE changes()=1")
            .bind(uuid(),familyId,actorUserId,personId,JSON.stringify({contentType,byteSize:bytes.byteLength}),createdAt),
          env.DB.prepare("INSERT OR IGNORE INTO person_photo_cleanup(object_key,created_at) SELECT ?,? WHERE changes()=1")
            .bind(old.object_key,createdAt)
        ]);
        if((updated[0]?.meta?.changes??0)!==1||(updated[1]?.meta?.changes??0)!==1)throw new Error("photo_update_or_audit_not_authorized");
        dbCommitted=true;
        await tryDeleteQueuedObject(env.DB,env.PERSON_PHOTOS,old.object_key);
      }else{
        const inserted=await env.DB.batch([
          env.DB.prepare("INSERT INTO media(id,family_id,person_id,object_key,media_type,content_type,byte_size,metadata_json,uploaded_by_user_id,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=? AND p.life_status='alive') AND (EXISTS (SELECT 1 FROM family_members fm WHERE fm.family_id=? AND fm.user_id=? AND fm.role IN ('owner','admin','editor')) OR EXISTS (SELECT 1 FROM person_identity_links own WHERE own.family_id=? AND own.user_id=? AND (own.person_id=? OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=own.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=?) OR (r.to_person_id=own.person_id AND r.from_person_id=?))))))")
            .bind(mediaId,familyId,personId,objectKey,"person_portrait",contentType,bytes.byteLength,JSON.stringify({extension:rule.extension}),actorUserId,createdAt,personId,familyId,familyId,actorUserId,familyId,actorUserId,personId,personId,personId),
          env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?, 'person.portrait_uploaded', ?, ? WHERE changes()=1")
            .bind(uuid(),familyId,actorUserId,personId,JSON.stringify({contentType,byteSize:bytes.byteLength}),createdAt)
        ]);
        if((inserted[0]?.meta?.changes??0)!==1||(inserted[1]?.meta?.changes??0)!==1)throw new Error("photo_insert_or_audit_not_authorized");
        dbCommitted=true;
      }
      return response({data:{id:old?.id??mediaId,contentType,byteSize:bytes.byteLength,createdAt}},201);
    }catch{
      if(!dbCommitted)await env.PERSON_PHOTOS.delete(objectKey).catch(()=>undefined);
      return error(409,"photo_upload_failed","The portrait could not be saved. Please retry.");
    }
  }

  if(request.method==="DELETE"){
    if(!canMutate)return error(403,"forbidden","Only Owner, Admin or Editor can remove family portraits.");
    if(person.life_status==="deceased")return error(409,"deceased_portrait_immutable","A deceased person's portrait cannot be removed.");
    if(!env.PERSON_PHOTOS)return error(503,"photo_storage_unavailable","Person photo storage is not configured.");
    const media=await env.DB.prepare("SELECT id,object_key FROM media WHERE family_id=? AND person_id=? AND media_type='person_portrait' LIMIT 1")
      .bind(familyId,personId).first<{id:string;object_key:string}>();
    if(!media)return error(404,"photo_not_found","This person has no family portrait.");
    const removedAt=new Date().toISOString();
    const deleted=await env.DB.batch([
      env.DB.prepare("DELETE FROM media WHERE id=? AND family_id=? AND person_id=? AND EXISTS (SELECT 1 FROM persons p WHERE p.id=? AND p.family_id=? AND p.life_status='alive') AND (EXISTS (SELECT 1 FROM family_members fm WHERE fm.family_id=? AND fm.user_id=? AND fm.role IN ('owner','admin','editor')) OR EXISTS (SELECT 1 FROM person_identity_links own WHERE own.family_id=? AND own.user_id=? AND (own.person_id=? OR EXISTS (SELECT 1 FROM relationships r WHERE r.family_id=own.family_id AND r.relationship_type IN ('biological_parent','adoptive_parent','step_parent','spouse','partner','sibling') AND ((r.from_person_id=own.person_id AND r.to_person_id=?) OR (r.to_person_id=own.person_id AND r.from_person_id=?))))))")
        .bind(media.id,familyId,personId,personId,familyId,familyId,actorUserId,familyId,actorUserId,personId,personId,personId),
      env.DB.prepare("INSERT INTO audit_logs(id,family_id,actor_user_id,entity_type,entity_id,action,change_summary,created_at) SELECT ?,?,?, 'person',?,'person.portrait_removed',?,? WHERE changes()=1")
        .bind(uuid(),familyId,actorUserId,personId,JSON.stringify({mediaType:"person_portrait"}),removedAt),
      env.DB.prepare("INSERT OR IGNORE INTO person_photo_cleanup(object_key,created_at) SELECT ?,? WHERE changes()=1")
        .bind(media.object_key,removedAt)
    ]);
    if((deleted[0]?.meta?.changes??0)!==1||(deleted[1]?.meta?.changes??0)!==1)return error(409,"photo_remove_unavailable","The portrait or your permissions changed. Refresh and retry.");
    const cleaned=await tryDeleteQueuedObject(env.DB,env.PERSON_PHOTOS,media.object_key);
    return response({data:{removed:true,storageCleanupPending:!cleaned}});
  }
  return error(405,"method_not_allowed","This photo operation is not supported.");
}


async function queueObjectCleanup(db: D1Database, objectKey: string): Promise<void> {
  await db.prepare("INSERT OR IGNORE INTO person_photo_cleanup(object_key,created_at) VALUES(?,?)")
    .bind(objectKey,new Date().toISOString()).run();
}

async function tryDeleteQueuedObject(db: D1Database, bucket: R2Bucket, objectKey: string): Promise<boolean> {
  try {
    await bucket.delete(objectKey);
    await db.prepare("DELETE FROM person_photo_cleanup WHERE object_key=?").bind(objectKey).run();
    return true;
  } catch {
    await queueObjectCleanup(db,objectKey).catch(()=>undefined);
    return false;
  }
}

export async function cleanupQueuedPersonPhotoObjects(db: D1Database, bucket: R2Bucket, limit=50): Promise<number> {
  const pending=await db.prepare("SELECT object_key FROM person_photo_cleanup ORDER BY created_at LIMIT ?")
    .bind(limit).all<{object_key:string}>();
  let cleaned=0;
  for(const item of pending.results??[]){
    try{
      await bucket.delete(item.object_key);
      await db.prepare("DELETE FROM person_photo_cleanup WHERE object_key=?").bind(item.object_key).run();
      cleaned++;
    }catch{
      await db.prepare("UPDATE person_photo_cleanup SET attempts=attempts+1,last_error='R2 delete failed' WHERE object_key=?")
        .bind(item.object_key).run().catch(()=>undefined);
    }
  }
  return cleaned;
}
