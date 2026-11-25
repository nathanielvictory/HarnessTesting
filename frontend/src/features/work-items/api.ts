import { request } from '../../api/request';
import type { FileDiff, ImplementationDiff, WorkItem, WorkItemActivity, WorkItemCommand, WorkItemDetail, WorkItemStatus } from './types';

export function listWorkItems(projectId: number, status: WorkItemStatus, signal: AbortSignal) {
  return request<WorkItem[]>(`/projects/${projectId}/work-items?status=${status}`, undefined, signal);
}

export function createWorkItem(projectId: number, title: string, message: string) {
  return request<WorkItem>(`/projects/${projectId}/work-items`, { title, message });
}

export function getWorkItem(id: number, signal?: AbortSignal) {
  return request<WorkItemDetail>(`/work-items/${id}`, undefined, signal);
}

export function getWorkItemActivity(id: number, signal: AbortSignal) {
  return request<WorkItemActivity | null>(`/work-items/${id}/activity`, undefined, signal);
}

export function getImplementationDiff(itemId: number, nodeId: number, signal: AbortSignal) {
  return request<ImplementationDiff>(`/work-items/${itemId}/nodes/${nodeId}/diff`, undefined, signal);
}

export function getFileDiff(itemId: number, nodeId: number, fileIndex: number, commit: string, signal: AbortSignal) {
  return request<FileDiff>(`/work-items/${itemId}/nodes/${nodeId}/diff/files/${fileIndex}?commit=${encodeURIComponent(commit)}`,
    undefined, signal);
}

export function performWorkItemCommand(id: number, { type, ...body }: WorkItemCommand) {
  return request<WorkItemDetail>(`/work-items/${id}/${type}`, body);
}
