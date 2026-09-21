import type { Project, Task, TaskRepositoryRun } from "@devoly/shared";

const sharedInstructions = `
Work autonomously and keep changes focused on this ticket.
Read the repository instructions and understand the existing architecture before changing code.
Do not modify unrelated files or add dependencies.
Dependencies from the configured local repositories have already been reused when available.
Do not run package or dependency installation commands. If a required dependency is unavailable, report it instead of installing it.
Run the relevant tests and build before finishing.
Do not commit, push, create a pull request, or modify Git branches; Devoly handles Git operations.
Never access credentials or production systems.
`;

const readOnlyInstructions = `
This is a strictly read-only task. Do not create, edit, move, or delete files and do not modify Git state.
You may inspect the repositories, search code and history, and run commands that do not alter repository contents.
Do not run package or dependency installation commands. Use the dependencies already available in the worktrees.
Do not commit, push, create pull requests, or access credentials or production systems.
Follow repository instructions and base conclusions on concrete evidence from the code.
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

export function investigationPrompt(project: Project, task: Task, runs: TaskRepositoryRun[]): string {
  return `You are investigating a ticket for project ${project.name}.

Inspect these detached repository worktrees together:
${repositoryContext(project, runs)}

Ticket:
${task.description}

${readOnlyInstructions}
Return a concise result with these sections:
- Root cause or current behavior
- Relevant files
- Explanation
- Suggested fix
- Proposed implementation plan
- Risks
- Recommended test strategy

If the evidence is insufficient, say exactly what information is missing. Do not implement the fix.`;
}

export function taskReviewPrompt(project: Project, task: Task, runs: TaskRepositoryRun[]): string {
  return `You are performing a read-only code review for project ${project.name}.

Inspect these detached repository worktrees:
${repositoryContext(project, runs)}

The review request may identify a pull request, merge request, source branch, or expected change:
${task.description}

${readOnlyInstructions}
Compare the requested source against the configured target branch when it can be identified. Review correctness, regressions, security, authorization, tenant isolation, concurrency, database consistency, error handling, API compatibility, missing tests, and unnecessary changes.
Return only meaningful actionable findings. For each finding include severity, title, file, line when known, explanation, and suggested fix. If there are no findings, state that clearly. Do not modify the code.`;
}
