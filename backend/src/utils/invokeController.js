/**
 * Run an Express controller in-process and capture its JSON response, so one
 * flow can reuse another's validation and side effects (e.g. split a store
 * checkout into one createOrder call per shop).
 *
 * Resolves { status, payload } when the handler responds; rejects with the
 * error the handler passes to next().
 */
const invokeController = (handler, { user, body = {}, params = {}, query = {} }) =>
  new Promise((resolve, reject) => {
    const req = { body, params, query, headers: {}, user };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolve({ status: this.statusCode, payload });
        return this;
      },
      set() {
        return this;
      },
      setHeader() {},
    };
    Promise.resolve(handler(req, res, (err) => reject(err || new Error("Request was not handled")))).catch(reject);
  });

/** Same as invokeController, acting as the given customer. */
const invokeAsCustomer = (handler, customerId, body) =>
  invokeController(handler, { user: { id: String(customerId), _id: customerId, role: "customer" }, body });

module.exports = { invokeController, invokeAsCustomer };
