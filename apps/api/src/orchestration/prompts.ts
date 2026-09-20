import type { Project, Task, TaskRepositoryRun } from "@devoly/shared";

const sharedInstructions = `
Work autonomously and keep changes focused on this ticket.
Read the repository instructions and understand the existing architecture before changing code.
Do not modify unrelated files or add dependencies unless they are necessary.
Run the relevant tests and build before finishing.
Do not commit, push, create a pull request, or modify Git branches; Devoly handles Git operations.
Never access credentials or production systems.
`;

function repositoryContext(project: Project, runs: TaskRepositoryRun[]): string {
  return runs.map((run) => {
    const repository = project.repositories.find((item) => item.id === run.projectRepositoryId);
    return `- ${run.repositoryName}: ${run.worktreePath} (target branch: ${repository?.baseBranch ?? "unknown"})`;
  }).join("\n");
}

export function implementationPrompt(project: Project, task: Task, runs: TaskRepositoryRun[]): string {
  return `You are the implementation agent for project ${project.name}.

This logical project contains these isolated repository worktrees:
${repositoryContext(project, runs)}

Implement this ticket completely:

${task.description}

${sharedInstructions}
Analyze all repositories together, modify only the repositories required by the ticket, and keep cross-repository contracts consistent.
Inspect every final diff and leave all required worktrees with the complete implementation and tests.`;
}

export function reviewPrompt(project: Project, task: Task, runs: TaskRepositoryRun[]): string {
  return `You are a fresh, independent review agent for project ${project.name}.

Review the implementation across these repository worktrees:
${repositoryContext(project, runs)}

${task.description}

${sharedInstructions}
Inspect every repository diff against its listed target branch and check correctness, cross-repository contracts, regressions, security, concurrency, error handling, compatibility, and tests.
If you find a real issue, fix it directly in the appropriate worktree and run the relevant validation again.
Avoid stylistic churn and leave correct code unchanged.`;
}
