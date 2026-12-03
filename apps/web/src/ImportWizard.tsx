import { useMemo, useRef, useState } from "react";

type PersonRow = {key:string;givenName:string;middleName:string|null;familyName:string|null;gender:string;lifeStatus:string;birthDateKind:string;birthExactDate:string|null;birthYear:number|null;birthRangeStartYear:number|null;birthRangeEndYear:number|null;birthOriginalText:string|null;birthPlace:string|null;birthCountry:string|null;deathDateKind:string;deathExactDate:string|null;deathYear:number|null;deathRangeStartYear:number|null;deathRangeEndYear:number|null;deathOriginalText:string|null;biography:string|null};
type RelationshipRow={from:string;to:string;type:string};
type Workbook={people:PersonRow[];relationships:RelationshipRow[];errors:string[];warnings:string[]};
type ExistingPerson={id:string;display_name:string;given_name:string;middle_name:string|null;family_name:string|null};
type Preview={peopleCreated:number;peopleMatched:number;relationshipsToAdd:number;relationshipsConsidered:number;relationshipsSkipped:number;relationshipsSkippedByReason:Record<string,number>;skippedRelationshipDetails:Array<{from:string;to:string;type:string;reason:string}>};
const SS_NS="urn:schemas-microsoft-com:office:spreadsheet";
const types=new Set(["biological_parent","adoptive_parent","step_parent","spouse","partner","sibling"]);
const text=(value:string|null|undefined)=>value?.trim()||null;
const parseYear=(value:string|null)=>{if(!value?.trim())return null;const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=9999?n:null;};
function nameKey(p:{givenName?:string;middleName?:string|null;familyName?:string|null;given_name?:string;middle_name?:string|null;family_name?:string|null}){
 return [p.givenName??p.given_name,p.middleName??p.middle_name,p.familyName??p.family_name].filter(Boolean).join(" ").normalize("NFKC").toLowerCase().replace(/[\p{P}\p{S}]+/gu," ").replace(/\s+/g," ").trim();
}
function isExactDate(v:string|null){if(!v||! /^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split("-").map(Number);const x=new Date(Date.UTC(y,m-1,d));return x.getUTCFullYear()===y&&x.getUTCMonth()===m-1&&x.getUTCDate()===d;}
function dateErrors(p:PersonRow,row:number){
 const issues:string[]=[];
 for(const kindPrefix of ["birth","death"] as const){
  const d=kindPrefix==="birth"?{kind:p.birthDateKind,exact:p.birthExactDate,year:p.birthYear,start:p.birthRangeStartYear,end:p.birthRangeEndYear}:{kind:p.deathDateKind,exact:p.deathExactDate,year:p.deathYear,start:p.deathRangeStartYear,end:p.deathRangeEndYear}; const {kind,exact,year,start,end}=d;
  if(!["unknown","exact","year","approximate_year","range"].includes(kind)){issues.push("Row "+row+": unsupported "+kindPrefix+" date precision.");continue;}
  if(kind==="exact"&&(!isExactDate(exact)||year!==null||start!==null||end!==null))issues.push("Row "+row+": "+kindPrefix+" exact date must be a real YYYY-MM-DD date, without year or range fields.");
  if((kind==="year"||kind==="approximate_year")&&(year===null||exact!==null||start!==null||end!==null))issues.push("Row "+row+": "+kindPrefix+" year precision needs a year from 1 to 9999, without exact or range fields.");
  if(kind==="range"&&(start===null||end===null||start>end||exact!==null||year!==null))issues.push("Row "+row+": "+kindPrefix+" range needs valid start and end years in ascending order.");
  if(kind==="unknown"&&(exact!==null||year!==null||start!==null||end!==null))issues.push("Row "+row+": "+kindPrefix+" is marked Unknown but also has a date value.");
 }
 return issues;
}
function parseWorkbook(xml:string):Workbook{
 const errors:string[]=[],warnings:string[]=[];
 const doc=new DOMParser().parseFromString(xml.replace(/^\uFEFF/,""),"application/xml");
 if(doc.querySelector("parsererror"))throw new Error("This is not a readable Vansvriksh Excel XML workbook. Re-export the workbook and keep its .xls format.");
 const sheets=Array.from(doc.getElementsByTagNameNS("*","Worksheet"));
 const readSheet=(name:string)=>{
  const sheet=sheets.find(s=>s.getAttributeNS(SS_NS,"Name")===name||s.getAttribute("ss:Name")===name);
  if(!sheet)throw new Error("The workbook is missing the "+name+" sheet.");
  const rows=Array.from(sheet.getElementsByTagNameNS("*","Row")).map(row=>{
   const cells:string[]=[];let next=0;
   for(const cell of Array.from(row.getElementsByTagNameNS("*","Cell"))){
    const explicit=Number(cell.getAttributeNS(SS_NS,"Index")||cell.getAttribute("ss:Index")||0),index=explicit>0?explicit-1:next;
    cells[index]=cell.getElementsByTagNameNS("*","Data")[0]?.textContent??"";next=index+1;
   }
   return cells;
  });
  const headers=rows.shift()??[];
  if(!headers.some(Boolean))throw new Error("The "+name+" sheet has no column headers.");
  return rows.filter(row=>row.some(value=>value?.trim())).map(row=>Object.fromEntries(headers.map((key,index)=>[key,row[index]??""])));
 };
 const peopleRows=readSheet("People"),relationshipRows=readSheet("Relationships");
 if(!peopleRows.length)throw new Error("The People sheet has no records.");
 for(const col of ["person_id","given_name"])if(!peopleRows.some(row=>Object.hasOwn(row,col)))throw new Error("The People sheet is missing the "+col+" column.");
 const people=peopleRows.map((p,index):PersonRow=>{
  const row=index+2;
  const person:PersonRow={key:p.person_id??"",givenName:p.given_name||p.display_name||"",middleName:text(p.middle_name),familyName:text(p.family_name),gender:p.gender||"unspecified",lifeStatus:p.life_status||"alive",
   birthDateKind:p.birth_date_kind||"unknown",birthExactDate:text(p.birth_exact_date),birthYear:parseYear(p.birth_year??null),birthRangeStartYear:parseYear(p.birth_range_start_year??null),birthRangeEndYear:parseYear(p.birth_range_end_year??null),birthOriginalText:text(p.birth_original_text),birthPlace:text(p.birth_place),birthCountry:text(p.birth_country),
   deathDateKind:p.death_date_kind||"unknown",deathExactDate:text(p.death_exact_date),deathYear:parseYear(p.death_year??null),deathRangeStartYear:parseYear(p.death_range_start_year??null),deathRangeEndYear:parseYear(p.death_range_end_year??null),deathOriginalText:text(p.death_original_text),biography:text(p.biography)};
  if(!person.key.trim())errors.push("People row "+row+": person_id is required.");
  else if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(person.key))errors.push("People row "+row+": person_id must be a valid Vansvriksh profile ID.");
  for(const field of ["birth_year","birth_range_start_year","birth_range_end_year","death_year","death_range_start_year","death_range_end_year"])if(text(p[field])&&parseYear(p[field])===null)errors.push("People row "+row+": "+field+" must be a whole year from 1 to 9999.");
  if(!person.givenName.trim())errors.push("People row "+row+": given_name is required.");
  if(!["female","male","non_binary","unspecified"].includes(person.gender))errors.push("People row "+row+": gender is invalid.");
  if(!["alive","deceased"].includes(person.lifeStatus))errors.push("People row "+row+": life_status must be alive or deceased.");
  errors.push(...dateErrors(person,row));return person;
 });
 const ids=new Set<string>();
 people.forEach((p,i)=>{if(ids.has(p.key))errors.push("People row "+(i+2)+": duplicate person_id.");ids.add(p.key);});
 const relationships:RelationshipRow[]=[],seen=new Set<string>();
 relationshipRows.forEach((r,index)=>{
  const row=index+2,item={from:r.from_person_id??"",to:r.to_person_id??"",type:r.relationship_type??""};
  if(!item.from||!item.to||!item.type){errors.push("Relationships row "+row+": both person IDs and a relationship type are required.");return;}
  if(!types.has(item.type)){errors.push("Relationships row "+row+": unsupported relationship type.");return;}
  if(item.from===item.to){errors.push("Relationships row "+row+": self relationships are not allowed.");return;}
  if(!ids.has(item.from)||!ids.has(item.to)){errors.push("Relationships row "+row+": both IDs must be in the People sheet.");return;}
  const key=item.type==="spouse"?[item.from,item.to].sort().join("|")+"|spouse":[item.from,item.to,item.type].join("|");
  if(seen.has(key)){warnings.push("Relationships row "+row+" repeats a connection and will be ignored.");return;}seen.add(key);relationships.push(item);
 });
 return {people,relationships,errors,warnings};
}
function dateLabel(p:PersonRow,prefix:"birth"|"death"){
 const d=prefix==="birth"?{kind:p.birthDateKind,original:p.birthOriginalText,exact:p.birthExactDate,year:p.birthYear,start:p.birthRangeStartYear,end:p.birthRangeEndYear}:{kind:p.deathDateKind,original:p.deathOriginalText,exact:p.deathExactDate,year:p.deathYear,start:p.deathRangeStartYear,end:p.deathRangeEndYear};
 const value=d.kind==="exact"?d.exact??"missing date":d.kind==="year"?"Year "+d.year:d.kind==="approximate_year"?"Approx. "+d.year:d.kind==="range"?"Range "+d.start+"–"+d.end:"Unknown";
 return value+(d.original?" · source text: "+d.original:"");
}
export default function ImportWizard({familyId,familyName,existingPeople,request,onImported,disabled=false}:{
 familyId:string;familyName:string;existingPeople:ExistingPerson[];request:(path:string,method?:string,payload?:unknown)=>Promise<unknown>;onImported:(message:string)=>Promise<void>;disabled?:boolean;
}){
 const fileRef=useRef<HTMLInputElement>(null),[workbook,setWorkbook]=useState<Workbook|null>(null),[fileName,setFileName]=useState(""),[error,setError]=useState(""),[preview,setPreview]=useState<Preview|null>(null),[working,setWorking]=useState(false),[confirmDeceased,setConfirmDeceased]=useState(false),[resolutions,setResolutions]=useState<Record<string,"keep"|"skip">>({});
 const existingById=useMemo(()=>new Map(existingPeople.map(p=>[p.id,p])),[existingPeople]);
 const possible=useMemo(()=>{
  if(!workbook)return [];
  const existingNames=new Map<string,ExistingPerson[]>(),incomingNames=new Map<string,PersonRow[]>();
  for(const p of existingPeople){const k=nameKey(p);if(k)existingNames.set(k,[...(existingNames.get(k)??[]),p]);}
  for(const p of workbook.people){const k=nameKey(p);if(k)incomingNames.set(k,[...(incomingNames.get(k)??[]),p]);}
  return workbook.people.filter(p=>!existingById.has(p.key)&&((existingNames.get(nameKey(p))?.length??0)>0||(incomingNames.get(nameKey(p))?.length??0)>1)).map(person=>({person,matches:existingNames.get(nameKey(person))??[],groupCount:incomingNames.get(nameKey(person))?.length??0}));
 },[workbook,existingPeople,existingById]);
 const unresolved=possible.some(x=>!resolutions[x.person.key]);
 const people=workbook?.people.filter(p=>resolutions[p.key]!=="skip")??[];
 const keys=new Set(people.map(p=>p.key));
 const relationships=workbook?.relationships.filter(r=>keys.has(r.from)&&keys.has(r.to))??[];
 const deceased=people.filter(p=>p.lifeStatus==="deceased"||p.deathDateKind!=="unknown").length;
 const lookup=new Map([...existingPeople.map(p=>[p.id,p.display_name] as const),...(workbook?.people??[]).map(p=>[p.key,[p.givenName,p.middleName,p.familyName].filter(Boolean).join(" ")] as const)]);
 async function selectFile(file:File|null){
  setError("");setPreview(null);setResolutions({});setConfirmDeceased(false);if(!file){setWorkbook(null);setFileName("");return;}
  if(file.size>5*1024*1024){setWorkbook(null);setError("This workbook is over 5 MiB. Split it into smaller files.");return;}
  try{setWorkbook(parseWorkbook(await file.text()));setFileName(file.name);}catch(e){setWorkbook(null);setFileName("");setError(e instanceof Error?e.message:"Could not read this workbook.");}
 }
 async function validate(){
  if(!workbook)return;if(workbook.errors.length){setError("Fix the workbook issues before continuing.");return;}if(unresolved){setError("Resolve each possible duplicate before continuing.");return;}
  setWorking(true);setError("");try{const r=await request("/v1/families/"+familyId+"/import","POST",{people,relationships,preview:true}) as {data:Preview};setPreview(r.data);}catch(e){setError(e instanceof Error?e.message:"The workbook could not be validated.");}finally{setWorking(false);}
 }
 async function apply(){
  if(!preview||deceased&&!confirmDeceased)return;setWorking(true);setError("");
  try{const r=await request("/v1/families/"+familyId+"/import","POST",{people,relationships,confirmed:true,confirmDeceasedRecords:true}) as {data:Preview&{relationshipsCreated:number}};
   const reasons=Object.entries(r.data.relationshipsSkippedByReason??{}).map(([k,n])=>k+": "+n).join("; ")||"none";
   await onImported("Import complete: "+r.data.peopleCreated+" added, "+r.data.peopleMatched+" matched by ID; "+r.data.relationshipsCreated+" relationships added, "+r.data.relationshipsSkipped+" skipped. Reasons: "+reasons);
   setWorkbook(null);setPreview(null);setFileName("");
  }catch(e){setError(e instanceof Error?e.message:"Import could not be completed.");}finally{setWorking(false);}
 }
 return <><button type="button" className="button-secondary" disabled={disabled||working} onClick={()=>fileRef.current?.click()}>Import Excel</button>
  <input ref={fileRef} type="file" accept=".xls,.xml" hidden onChange={e=>{const f=e.currentTarget.files?.[0]??null;e.currentTarget.value="";void selectFile(f);}}/>
  {(workbook||error)&&<div className="modal-backdrop"><section className="death-dialog import-review-dialog" role="dialog" aria-modal="true" aria-labelledby="import-review-title" style={{maxWidth:900,maxHeight:"90vh",overflowY:"auto"}}>
   <p className="eyebrow">SAFE WORKBOOK IMPORT</p><h3 id="import-review-title">Review {fileName||"workbook"} for {familyName}</h3><p>Nothing is imported yet. The workbook is checked first; changes happen only after you review the server results and confirm.</p>
   {error&&<p className="message error" role="alert">{error}</p>}
   {workbook&&<><div className="import-review-summary"><strong>{workbook.people.length} people</strong><span>{workbook.relationships.length} relationships</span><span>{deceased} deceased</span></div>
    <section><h4>Date precision is preserved</h4><p>Exact dates, years, approximate years, ranges and original source text stay in their own fields. A year-only or uncertain date will not be turned into an exact date.</p>
     <div className="import-date-list">{workbook.people.slice(0,8).map(p=><p key={p.key||p.givenName}><strong>{[p.givenName,p.middleName,p.familyName].filter(Boolean).join(" ")}</strong> — birth: {dateLabel(p,"birth")}; death: {dateLabel(p,"death")}</p>)}{workbook.people.length>8&&<p>Showing 8 of {workbook.people.length}; all date fields are checked and preserved.</p>}</div></section>
    {!!workbook.errors.length&&<section role="alert"><h4>Fix these workbook issues first ({workbook.errors.length})</h4><ul>{workbook.errors.slice(0,20).map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
    {!!workbook.warnings.length&&<section><h4>Workbook notes</h4><ul>{workbook.warnings.slice(0,10).map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
    {!!possible.length&&<section><h4>Possible duplicate names ({possible.length})</h4><p>Same names may be different people. Choose whether each row stays as a separate profile or is skipped. Existing records are never overwritten.</p>
     {possible.map(({person,matches,groupCount})=><article key={person.key}><strong>{[person.givenName,person.middleName,person.familyName].filter(Boolean).join(" ")}</strong><small>{matches.length?"Possible existing match: "+matches.map(p=>p.display_name).join(", "):"Repeated name in this workbook"}{groupCount>1?" · "+groupCount+" workbook rows share this name":""}</small>
      <label><input type="radio" name={"duplicate-"+person.key} checked={resolutions[person.key]==="keep"} onChange={()=>setResolutions(v=>({...v,[person.key]:"keep"}))}/> Keep separately</label>
      <label><input type="radio" name={"duplicate-"+person.key} checked={resolutions[person.key]==="skip"} onChange={()=>setResolutions(v=>({...v,[person.key]:"skip"}))}/> Skip this row</label></article>)}
    </section>}
    <div className="death-actions"><button type="button" className="button-secondary" disabled={working} onClick={()=>{setWorkbook(null);setPreview(null);setError("");setFileName("");}}>Cancel</button>
     {!preview?<button type="button" disabled={working||!!workbook.errors.length||unresolved} onClick={()=>void validate()}>{working?"Checking…":"Check workbook"}</button>:<button type="button" disabled={working||!!deceased&&!confirmDeceased||preview.peopleCreated+preview.peopleMatched===0} onClick={()=>void apply()}>{working?"Importing…":"Import reviewed workbook"}</button>}</div>
    {preview&&<section><h4>Server validation complete</h4><p>{preview.peopleCreated} new people · {preview.peopleMatched} existing IDs (unchanged) · {preview.relationshipsToAdd} connections eligible to add · {preview.relationshipsSkipped} skipped.</p>
     {Object.keys(preview.relationshipsSkippedByReason??{}).length>0&&<p>Skipped connections: {Object.entries(preview.relationshipsSkippedByReason).map(([k,n])=>k+": "+n).join("; ")}</p>}
     {preview.skippedRelationshipDetails?.length>0&&<ul>{preview.skippedRelationshipDetails.slice(0,8).map((x,i)=><li key={i}>{lookup.get(x.from)??"Person"} → {lookup.get(x.to)??"Person"}: {x.reason}</li>)}</ul>}
     {deceased>0&&<label><input type="checkbox" checked={confirmDeceased} onChange={e=>setConfirmDeceased(e.target.checked)}/> I reviewed the deceased profiles and confirm their import.</label>}
     <p>Review the counts and skipped-connection reasons. No changes have been applied yet.</p></section>}
   </>}
  </section></div>}
 </>;
}
