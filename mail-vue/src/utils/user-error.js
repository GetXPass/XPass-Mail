const TECHNICAL_ERROR = /D1_ERROR|SQLITE_(?:ERROR|CONSTRAINT|MISMATCH)|\bSQL\b|parameter bindings?|no such (?:table|column)|stack trace|ReferenceError|TypeError|is not defined|cannot read propert|ECONN|fetch failed|timeout|timed out/i;

function errorText(error) {
  return String(
    error?.message
      || error?.data?.message
      || error?.response?.data?.message
      || error
      || ''
  ).trim();
}

export function isTechnicalError(error) {
  return TECHNICAL_ERROR.test(errorText(error));
}

export function userErrorMessage(error, fallback = 'We could not complete that action. Please try again.') {
  const text = errorText(error);
  return text && !TECHNICAL_ERROR.test(text) ? text : fallback;
}

export default userErrorMessage;
