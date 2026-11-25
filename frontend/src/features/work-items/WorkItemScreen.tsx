import { useState } from 'react';
import { Conversation } from './Conversation';
import { GraphHistory } from './GraphHistory';
import { ImplementationChanges } from './ImplementationChanges';
import { nodeLabel } from './labels';
import { MessageMarkdown } from './MessageMarkdown';
import type { RepositoryLinks } from './MessageMarkdown';
import { StepPane } from './steps/StepPane';
import type { PerformCommand } from './steps/types';
import { useNodeDraft } from './steps/useNodeDraft';
import type { ApprovalInput, Transition, WorkItemActivity, WorkItemDetail, WorkNode } from './types';
import './work-item.css';

interface Props {
  detail: WorkItemDetail;
  activity: WorkItemActivity | null;
  busy: boolean;
  perform: PerformCommand;
}

export function WorkItemScreen({ detail, activity, busy, perform }: Props) {
  const [selection, setSelection] = useState<number | null>(null);
  const [graphOpen, setGraphOpen] = useState(false);
  const closed = detail.work_item.status === 'complete';
  const defaultId = activity && activity.status !== 'done' ? activity.node_id
    : detail.ready_node_ids[0] ?? detail.nodes.at(-1)?.id;
  const node = detail.nodes.find(candidate => candidate.id === (selection ?? defaultId))
    ?? detail.nodes.find(candidate => candidate.id === defaultId);
  const links = { itemId: detail.work_item.id, repositoryPath: detail.project.repository_path };
  const currentActivity = detail.nodes.find(candidate => candidate.id === activity?.node_id);

  return <div className="work-grid">
    <button className="history-toggle" aria-expanded={graphOpen} aria-controls="work-item-history"
      onClick={() => setGraphOpen(open => !open)}>{graphOpen ? 'Hide graph' : 'Show graph'}</button>
    <div className="step-slot">
      {activity && <div className="turn-status" data-status={activity.status}
        role={activity.status === 'failed' ? 'alert' : 'status'}>
        <strong>{nodeLabel(currentActivity)}</strong>
        <span>{activity.status === 'failed' ? activity.error || 'Turn failed'
          : activity.status === 'done' ? 'Turn complete' : activity.label}</span>
        {activity.status === 'running' && activity.tools.at(-1) &&
          <code title="Latest tool">{activity.tools.at(-1)}</code>}
      </div>}
      {node ? <NodePanel key={node.id} node={node} detail={detail} closed={closed} busy={busy}
        links={links} perform={perform} selectNode={setSelection} /> : <p className="empty">This work item has no nodes.</p>}
    </div>
    <GraphHistory detail={detail} selectedId={node?.id} expanded={graphOpen} selectNode={id => {
      setSelection(id);
      setGraphOpen(false);
    }} />
  </div>;
}

function NodePanel({ node, detail, closed, busy, links, perform, selectNode }: {
  node: WorkNode;
  detail: WorkItemDetail;
  closed: boolean;
  busy: boolean;
  links: RepositoryLinks;
  perform: PerformCommand;
  selectNode: (id: number) => void;
}) {
  const [{ text: message }, saveDraft] = useNodeDraft(node.id);
  const ready = detail.ready_node_ids.includes(node.id);
  const nodes = new Map(detail.nodes.map(candidate => [candidate.id, candidate]));
  const approvals = detail.transitions.flatMap(edge => {
    if (edge.status !== 'pending' || (edge.from_node_id !== node.id && edge.to_node_id !== node.id)) return [];
    const source = nodes.get(edge.from_node_id);
    const target = nodes.get(edge.to_node_id);
    if (!source || !target || (source.status !== 'done' && !detail.ready_node_ids.includes(source.id))) return [];
    if (target.status !== (edge.outcome === 'rollback' ? 'done' : 'pending')) return [];
    return [{ edge, source, target }];
  });
  const rollbackTargets = ready ? findPredecessors(detail, node.id) : [];
  const review = node.node_type === 'human_review';
  const implementation = node.node_type === 'implementation';
  const changes = review || (implementation && node.data.checkpoint_sha != null);
  const canMessage = !closed && ready && node.conversation_started;
  const retry = !closed && ready && !node.conversation_started && !busy;

  return <StepPane title={nodeLabel(node)} followLatest={canMessage} actions={canMessage &&
    <form className="composer" onSubmit={event => {
      event.preventDefault();
      if (!busy && message.trim()) {
        perform({ type: 'messages', node_id: node.id, message }, () => saveDraft({ text: '' }));
      }
    }}>
      <textarea aria-label="Message" placeholder="Message the agent…" value={message}
        onChange={event => saveDraft({ text: event.target.value })} rows={2} disabled={busy} required />
      <button className="primary" disabled={busy || !message.trim()}>Send</button>
    </form>
  }>
    {changes && <details className="step-disclosure">
      <summary>Saved changes</summary>
      <ImplementationChanges key={review ? node.commit_sha : node.data.checkpoint_sha}
        itemId={links.itemId} nodeId={node.id} />
    </details>}
    <Conversation node={node} links={links} />
    {retry && <div className="step-state unstarted-node">
      <p>This node has no saved conversation.</p>
      <button type="button" onClick={() => perform({ type: 'retry', node_id: node.id })}>Retry first turn</button>
    </div>}
    {!closed && approvals.length > 0 && <section className="approval-section" aria-label="Pending approvals">
      <h4>Pending approval</h4>
      {approvals.map(({ edge, source, target }) => <EdgeApproval key={edge.id} edge={edge} source={source}
        target={target} links={links} busy={busy} expanded={approvals.length === 1}
        perform={perform} onApproved={() => {
          if (edge.outcome === 'rollback' || !approvals.some(other => other.edge.id !== edge.id && other.source.id === source.id)) {
            selectNode(edge.to_node_id);
          }
        }} />)}
    </section>}
    {!closed && rollbackTargets.length > 0 && <RollbackForm node={node} targets={rollbackTargets}
      busy={busy} perform={perform} />}
  </StepPane>;
}

function findPredecessors(detail: WorkItemDetail, id: number) {
  const pending = [id];
  const visited = new Set(pending);
  while (pending.length) {
    const target = pending.pop();
    for (const edge of detail.transitions) {
      if (edge.to_node_id !== target || edge.status !== 'approved' || edge.outcome === 'rollback'
          || visited.has(edge.from_node_id)) continue;
      visited.add(edge.from_node_id);
      pending.push(edge.from_node_id);
    }
  }
  return detail.nodes.filter(node => node.id !== id && node.status === 'done' && visited.has(node.id))
    .sort((a, b) => b.id - a.id);
}

const inputLabels: Record<keyof ApprovalInput, string> = {
  goal: 'Goal', brief: 'Brief', plan: 'Technical plan', feedback: 'Implementation feedback',
};

function EdgeApproval({ edge, source, target, links, busy, expanded, perform, onApproved }: {
  edge: Transition;
  source: WorkNode;
  target: WorkNode;
  links: RepositoryLinks;
  busy: boolean;
  expanded: boolean;
  perform: PerformCommand;
  onApproved: () => void;
}) {
  const [edits, setEdits] = useState<ApprovalInput | null>(null);
  const rollback = edge.outcome === 'rollback';
  const fields: (keyof ApprovalInput)[] = [];
  if (!rollback) {
    if (target.node_type === 'goal_alignment') fields.push('goal');
    if (target.node_type === 'technical_planning') fields.push('brief');
    if (target.node_type === 'implementation') fields.push('brief', 'plan', 'feedback');
  }

  return <details className="approval-card" open={expanded || undefined}>
    <summary>{rollback ? 'Rollback to ' : 'To '}{nodeLabel(target)} <small>#{target.id}</small></summary>
    <form onSubmit={event => {
      event.preventDefault();
      const data = Object.fromEntries(fields.filter(field => edits?.[field] !== undefined
        && edits[field] !== (target.data[field] ?? '')).map(field => [field, edits?.[field]]));
      perform({ type: 'approve', edge_id: edge.id, data: Object.keys(data).length ? data : undefined }, onApproved);
    }}>
      <p className="muted">From {nodeLabel(source)} #{source.id}</p>
      {edge.data?.note && <p>{edge.data.note}</p>}
      {fields.map(field => edits !== null
        ? <label key={field}>{inputLabels[field]}{field === 'feedback' && <span className="muted"> (optional)</span>}
          <textarea rows={field === 'plan' ? 8 : 4} disabled={busy} value={edits[field] ?? target.data[field] ?? ''}
            onChange={event => setEdits({ ...edits, [field]: event.target.value })} />
        </label>
        : target.data[field] && <div className="approval-input" key={field}>
          <h5>{inputLabels[field]}</h5>
          <MessageMarkdown text={target.data[field]} links={links} nodeId={target.id} />
        </div>)}
      {!rollback && fields.length === 0 && target.data.summary &&
        <MessageMarkdown text={target.data.summary} links={links} nodeId={target.id} />}
      <div className="approval-actions">
        {fields.length > 0 && <button type="button" disabled={busy} onClick={() => setEdits(edits === null ? {} : null)}>
          {edits === null ? 'Edit inputs' : 'Discard edits'}
        </button>}
        <button className="primary" disabled={busy}>{rollback ? 'Approve rollback' : 'Approve edge'}</button>
      </div>
    </form>
  </details>;
}

function RollbackForm({ node, targets, busy, perform }: {
  node: WorkNode;
  targets: WorkNode[];
  busy: boolean;
  perform: PerformCommand;
}) {
  const [targetId, setTargetId] = useState('');
  const [note, setNote] = useState('');
  return <details className="step-disclosure rollback-form">
    <summary>Add rollback edge</summary>
    <form className="stack" onSubmit={event => {
      event.preventDefault();
      if (targetId) perform({ type: 'rollback', node_id: node.id, target_id: Number(targetId), note }, () => {
        setNote('');
        setTargetId('');
      });
    }}>
      <label>Return to
        <select required disabled={busy} value={targetId} onChange={event => setTargetId(event.target.value)}>
          <option value="">Choose an earlier node</option>
          {targets.map(target => <option key={target.id} value={target.id}>{nodeLabel(target)} #{target.id}</option>)}
        </select>
      </label>
      <label>Note <span className="muted">(optional)</span>
        <textarea rows={2} disabled={busy} value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <div><button disabled={busy || !targetId}>Add pending rollback</button></div>
    </form>
  </details>;
}
