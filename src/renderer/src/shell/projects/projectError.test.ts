import { projectError } from './projectError';

const projects = [{ name: 'Maple' }, {}];

describe('projectError', () => {
  test.each([
    {
      name: 'names the project and field',
      error: 'saving config: projects.0.plannerDir: must be an absolute path',
      want: 'saving config: Planner folder of Maple must be an absolute path',
    },
    {
      name: 'names the list field of a refused entry',
      error: 'saving config: projects.0.otherRepos.1: must be owner/name',
      want: 'saving config: Other repos of Maple must be owner/name',
    },
    {
      name: 'puts a colon before a message that does not start with must',
      error: 'saving config: projects.0.jiraBoardId: Invalid input',
      want: 'saving config: Jira board ID of Maple: Invalid input',
    },
    {
      name: 'numbers a project with no name from 1',
      error: 'saving config: projects.1.name: Invalid input',
      want: 'saving config: Name of project 2: Invalid input',
    },
    {
      name: 'keeps an error about something else',
      error: 'saving config: duplicate jiraKey MPL',
      want: 'saving config: duplicate jiraKey MPL',
    },
  ])('$name', ({ error, want }) => {
    // when
    const shown = projectError(error, projects);
    // then
    expect(shown).toBe(want);
  });
});
