import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function Modal({open,onOpenChange,title,description,children,size='normal'}:{open:boolean;onOpenChange:(open:boolean)=>void;title:string;description?:string;children:ReactNode;size?:'normal'|'wide'}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content className={`modal-content ${size==='wide'?'modal-wide':''}`}>
        <div className="modal-heading">
          <div><Dialog.Title className="modal-title">{title}</Dialog.Title>{description&&<Dialog.Description className="modal-description">{description}</Dialog.Description>}</div>
          <Dialog.Close className="icon-button" aria-label="Close"><X size={18}/></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

export function Button({children,variant='primary',size='normal',...props}:{children:ReactNode;variant?:'primary'|'secondary'|'quiet'|'danger';size?:'normal'|'small';type?:'button'|'submit'|'reset';onClick?:()=>void;disabled?:boolean;className?:string}) {
  return <button {...props} className={`button button-${variant} button-${size} ${props.className??''}`}>{children}</button>
}

export function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}) {
  return <label className="field"><span className="field-label">{label}</span>{children}{hint&&<span className="field-hint">{hint}</span>}</label>
}

export function EmptyState({title,detail}:{title:string;detail:string}) {
  return <div className="empty-state"><div className="empty-mark">· · ·</div><strong>{title}</strong><span>{detail}</span></div>
}

export function StatusBadge({children}:{children:string}) {
  const normalized=children.toLowerCase().replaceAll(' ','-')
  return <span className={`status status-${normalized}`}>{children}</span>
}

export function DataTable({headers,children,empty}:{headers:string[];children:ReactNode;empty?:ReactNode}) {
  return <div className="table-wrap"><table className="data-table"><thead><tr>{headers.map(header=><th key={header}>{header}</th>)}</tr></thead><tbody>{children}</tbody></table>{!children&&empty}</div>
}

export function PageTitle({eyebrow,title,description,actions}:{eyebrow?:string;title:string;description:string;actions?:ReactNode}) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow??'WORKSPACE'}</div><h1>{title}</h1><p>{description}</p></div>{actions&&<div className="page-actions">{actions}</div>}</div>
}
