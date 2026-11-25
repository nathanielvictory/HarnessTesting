import { useEffect, useState } from 'react';
import { errorMessage } from '../api/request';
import { listProjects, registerProject } from '../features/projects/api';
import type { NewProject, Project } from '../features/projects/api';
import { createWorkItem, getWorkItem, getWorkItemActivity, listWorkItems, performWorkItemCommand } from '../features/work-items/api';
import type { WorkItem, WorkItemActivity, WorkItemCommand, WorkItemDetail, WorkItemStatus } from '../features/work-items/types';

export function useWorkspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [filter, setFilter] = useState<WorkItemStatus>('in_progress');
  const [items, setItems] = useState<WorkItem[]>([]);
  const [listRevision, setListRevision] = useState(0);
  const [detail, setDetail] = useState<WorkItemDetail | null>(null);
  const [activity, setActivity] = useState<{ itemId: number; value: WorkItemActivity | null } | null>(null);
  const [activityRevision, setActivityRevision] = useState(0);
  const [checkingActivity, setCheckingActivity] = useState(false);
  const itemId = detail?.work_item.id;
  const [busy, setBusy] = useState('Loading projects…');
  const [error, setError] = useState('');
  const [form, setForm] = useState<'project' | 'item' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    listProjects(signal).then(rows => {
      if (signal.aborted) return;
      setProjects(rows);
      setProjectId(rows[0]?.id ?? null);
      if (!rows.length) setForm('project');
    }).catch(error => {
      if (!signal.aborted) setError(errorMessage(error));
    }).finally(() => {
      if (!signal.aborted) setBusy('');
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (projectId === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    listWorkItems(projectId, filter, signal).then(rows => {
      if (!signal.aborted) setItems(rows);
    }).catch(error => {
      if (!signal.aborted) setError(errorMessage(error));
    });
    return () => controller.abort();
  }, [projectId, filter, listRevision]);

  useEffect(() => {
    if (itemId === undefined) return;
    const controller = new AbortController();
    let timer: number | undefined;
    setCheckingActivity(true);

    async function poll(id: number) {
      try {
        const result = await getWorkItemActivity(id, controller.signal);
        if (controller.signal.aborted) return;
        if (result?.status === 'running') {
          setActivity({ itemId: id, value: result });
          setCheckingActivity(false);
          timer = window.setTimeout(() => void poll(id), 650);
          return;
        }
        if (result) {
          const updated = await getWorkItem(id, controller.signal);
          if (controller.signal.aborted) return;
          setDetail(updated);
        }
        setActivity({ itemId: id, value: result });
        setCheckingActivity(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        setError(errorMessage(error));
        setActivity(null);
        setCheckingActivity(false);
      }
    }

    void poll(itemId);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [itemId, activityRevision]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy('');
    }
  }

  function selectProject(id: number) {
    if (id === projectId) return;
    setProjectId(id);
    setItems([]);
    setDetail(null);
    setCheckingActivity(false);
    setFilter('in_progress');
    setForm(null);
  }

  function selectFilter(status: WorkItemStatus) {
    if (status === filter) return;
    setItems([]);
    setFilter(status);
  }

  function toggleForm(target: 'project' | 'item') {
    setForm(current => current === target ? null : target);
  }

  function register(project: NewProject) {
    return run('Registering project', async () => {
      const registered = await registerProject(project);
      setProjects(rows => [...rows, registered]);
      selectProject(registered.id);
    });
  }

  function createItem(title: string, message: string) {
    if (projectId === null) return;
    return run('Creating work item', async () => {
      const item = await createWorkItem(projectId, title, message);
      selectFilter('in_progress');
      setListRevision(revision => revision + 1);
      setForm(null);
      setDetail(await getWorkItem(item.id));
    });
  }

  function openItem(id: number) {
    return run('Opening work item', async () => {
      setDetail(await getWorkItem(id));
      setActivityRevision(revision => revision + 1);
    });
  }

  function perform(command: WorkItemCommand, onSubmitted?: () => void) {
    if (!detail) return;
    const id = detail.work_item.id;
    return run(commandLabel(command), async () => {
      const updated = await performWorkItemCommand(id, command);
      onSubmitted?.();
      setDetail(updated);

      if (command.type === 'messages' || command.type === 'approve' || command.type === 'retry') {
        setCheckingActivity(true);
        setActivityRevision(revision => revision + 1);
      }

      if (updated.work_item.status === 'complete') {
        if (command.type === 'close') selectFilter('complete');
        setListRevision(revision => revision + 1);
      }
    });
  }

  return {
    projects, project: projects.find(project => project.id === projectId), projectId,
    filter, items, detail, busy, error, form, checkingActivity,
    activity: activity?.itemId === itemId ? activity?.value ?? null : null,
    selectProject, selectFilter, toggleForm, register, createItem, openItem, perform,
  };
}

function commandLabel(command: WorkItemCommand) {
  switch (command.type) {
    case 'messages': return 'Sending message';
    case 'approve': return 'Saving approval';
    case 'close': return 'Closing the work item';
    case 'rollback': return 'Adding rollback edge';
    case 'retry': return 'Retrying first turn';
  }
}
