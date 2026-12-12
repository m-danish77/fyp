import { NextFunction, Request, RequestHandler, Response } from "express";

type AsyncHandler<Req extends Request> = (
  req: Req,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

/**
 * Wraps an async Express handler so rejected promises reach the central error
 * middleware. Without this, every route needs its own try/catch block.
 */
export function asyncHandler<Req extends Request = Request>(
  handler: AsyncHandler<Req>
): RequestHandler {
  return (req, res, next) => {
    try {
      Promise.resolve(handler(req as Req, res, next)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}
