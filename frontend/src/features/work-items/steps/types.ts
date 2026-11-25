import type { WorkItemCommand } from '../types';

export type PerformCommand = (command: WorkItemCommand, onSubmitted?: () => void) => void;
