// Cached readers still load grading keys from an external script.
function matchingReaderQuestions(shared) {
  const script = document.getElementById('question-data');
  if (shared?.version && shared.version === script?.dataset.questionVersion) return true;

  if (!document.getElementById('question-reload')) {
    for (const control of document.querySelectorAll('.answer-radio, [data-grade]')) control.disabled = true;
    const notice = document.createElement('p');
    notice.id = 'question-reload';
    notice.setAttribute('role', 'alert');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reload paper';
    button.addEventListener('click', () => location.reload());
    notice.append('This paper and its answer data are from different versions. Reload before answering. ', button);
    document.querySelector('.reader-subbar').after(notice);
  }
  return false;
}

if (typeof document !== 'undefined' && document.getElementById('question-data') &&
    !matchingReaderQuestions(globalThis.AstraQuestions)) globalThis.AstraQuestions = null;
