// Checks for builds asked for with no folder picked (public/projects.js): what counts as a request to build something
// new, the name the user gave the project, and how a name the model suggests is cleaned. Run: node --test scripts/checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, projectNameFrom, cleanModelName, fallbackName } from '../../public/projects.js';

test('requests to build something new count; questions, changes, documents, notes and folders given do not', () => {
  for (const t of ['create a calculator app', 'Make a snake game called Snake Rush in JavaScript', 'buatkan aplikasi kalkulator namanya Kalku', 'bikin game ular dong', 'Can you make a weather dashboard?', 'write a python script that renames my photos', 'please build a pomodoro timer', 'create a note-taking app', 'make a simple hello page'])
    assert.ok(buildRequest(t), t);
  for (const t of ['how do I make a calculator app?', 'make my app faster', 'make a presentation about cats', 'write a poem about apps', 'create a note about my app idea', 'fix the login page', 'what is the best game engine', 'read C:\\code\\app.js and make an app from it', 'write a function that adds two numbers', 'write a one-page summary of this article'])
    assert.ok(!buildRequest(t), t);
});

test('the name the user gave is the folder name', () => {
  const cases = {
    'create a calculator app and name it Calcy Pro': 'Calcy Pro',
    'Make a snake game called Snake Rush in JavaScript': 'Snake Rush',
    'build me a todo list website, call it "Done Deal"': 'Done Deal',
    'buatkan aplikasi kalkulator namanya Kalku': 'Kalku',
    'make a landing page for my bakery and name the site Sweet Crumbs': 'Sweet Crumbs',
    'create a calculator app': '',
    'create an app with a button called Submit': '', // a button's name is not the project's
  };
  for (const [t, want] of Object.entries(cases)) assert.equal(projectNameFrom(t), want, t);
});

test('a name from the model is cleaned, and an answer that is not a name is dropped', () => {
  assert.equal(cleanModelName('Star Catcher'), 'Star Catcher');
  assert.equal(cleanModelName('"Calc Master"'), 'Calc Master');
  assert.equal(cleanModelName('Name: Weather Board.'), 'Weather Board');
  assert.equal(cleanModelName('**Pomodoro Pal**'), 'Pomodoro Pal');
  assert.equal(cleanModelName('Sure! Here is a name: Foo'), '');
  assert.equal(cleanModelName('This project could be named the amazing wonderful thing app'), '');
});

test('last resort: the thing asked for', () => {
  assert.equal(fallbackName('create a simple calculator app'), 'Calculator App');
  assert.equal(fallbackName('make a landing page for my bakery and name the site Sweet Crumbs'), 'Landing Page');
});
