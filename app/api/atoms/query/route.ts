/** Compute one atom without persisting it — what an "ask" on a block does. */
import { handleAtom } from "../handler";

export async function POST(request: Request) {
  return handleAtom(request, false);
}
