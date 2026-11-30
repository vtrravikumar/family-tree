import { useCallback,useEffect,useState } from "react";

type Notification={
  id:string;family_id:string;person_id:string;event_type:string;created_at:string;read_at:string|null;
  family_name:string;person_name:string;actor_name:string;
};
type Props={request:(path:string,method?:string,payload?:unknown)=>Promise<unknown>;onOpen:(familyId:string,personId:string)=>void};

export default function NotificationBell({request,onOpen}:Props){
  const [items,setItems]=useState<Notification[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const unread=items.filter(item=>!item.read_at).length;
  const refresh=useCallback(async()=>{
    setLoading(true);setError("");
    try{const result=await request("/v1/notifications") as {data:Notification[]};setItems(result.data||[]);}
    catch(e){setError(e instanceof Error?e.message:"Notifications could not be loaded.");}
    finally{setLoading(false);}
  },[request]);
  useEffect(()=>{void refresh();},[refresh]);
  async function markRead(item:Notification){
    if(item.read_at)return;
    try{if(!item.read_at){await request("/v1/notifications/"+item.id+"/read","POST");setItems(current=>current.map(value=>value.id===item.id?{...value,read_at:new Date().toISOString()}:value));}onOpen(item.family_id,item.person_id);}
    catch(e){setError(e instanceof Error?e.message:"Notification could not be opened.");}
  }
  return <details className="notification-menu">
    <summary aria-label={unread?unread+" unread notifications":"Notifications"} title="Notifications">
      <span aria-hidden="true">♧</span><span>Notifications</span>{unread>0&&<span className="notification-count">{unread>99?"99+":unread}</span>}
    </summary>
    <div className="notification-popover">
      <div className="notification-popover-heading"><strong>Notifications</strong><button type="button" disabled={loading} onClick={()=>void refresh()}>{loading?"Refreshing…":"Refresh"}</button></div>
      {error&&<p className="message error" role="alert">{error}</p>}
      {!items.length&&!loading?<p className="notification-empty">You’re all caught up. Profile updates will appear here.</p>:<div className="notification-list">
        {items.map(item=><article key={item.id} className={item.read_at?"notification-item":"notification-item unread"}>
          <button type="button" onClick={()=>void markRead(item)}>
            <strong>{item.actor_name} updated {item.person_name}’s profile</strong>
            <span>{item.family_name}</span>
            <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
            {!item.read_at&&<small>Mark as read</small>}
          </button>
        </article>)}
      </div>}
    </div>
  </details>;
}
