import type { Project } from '../projects/api';

export type WorkItemStatus = 'in_progress' | 'complete';

export interface WorkItem {
  id: number;
  title: string | null;
  status: WorkItemStatus;
}

export interface WorkNode {
  id: number;
  node_type: string;
  model: string | null;
  branch_ref: string | null;
  commit_sha: string;
  conversation_started: boolean;
  status: 'pending' | 'done' | 'superseded';
  data: {
    goal?: string | null;
    brief?: string;
    plan?: string;
    summary?: string | null;
    checkpoint_sha?: string | null;
    feedback?: string | null;
  };
  messages: { role: 'user' | 'assistant'; text: string }[];
}

export interface Transition {
  id: number;
  from_node_id: number;
  to_node_id: number;
  outbound_order: number;
  outcome: string;
  status: 'pending' | 'approved';
  data: { note: string } | null;
}

export interface Review {
  target_id: number;
  earlier_ids: number[];
}

export interface WorkItemDetail {
  project: Project;
  work_item: WorkItem;
  entry_node_id: number | null;
  ready_node_ids: number[];
  blocked: Record<number, { node_id: number; reason: string }[]>;
  reviews: Record<number, Review>;
  nodes: WorkNode[];
  transitions: Transition[];
}

export interface WorkItemActivity {
  node_id: number;
  label: string;
  status: 'running' | 'done' | 'failed';
  tools: string[];
  error: string | null;
}

export interface ImplementationDiff {
  base_commit: string;
  commit: string;
  files: ChangedFile[];
}

export interface ChangedFile {
  status: string;
  old_path: string | null;
  new_path: string | null;
  old_mode: string;
  new_mode: string;
}

export interface FileDiff {
  binary: boolean;
  patch?: string;
  before?: string;
  after?: string;
}

export type ApprovalInput = Partial<Record<'goal' | 'brief' | 'plan' | 'feedback', string>>;

export type WorkItemCommand =
  | { type: 'close' }
  | { type: 'messages'; node_id: number; message: string }
  | { type: 'approve'; edge_id: number; data?: ApprovalInput }
  | { type: 'rollback'; node_id: number; target_id: number; note: string }
  | { type: 'retry'; node_id: number };
