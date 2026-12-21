// Relative so browser requests use the origin serving the page (localhost, UAT, production).
const HOST = "/api/";

const VERBS = {
  POST: 'POST',
  GET: 'GET',
  DELETE: 'DELETE',
  PUT: 'PUT'
};

export { VERBS, HOST };
