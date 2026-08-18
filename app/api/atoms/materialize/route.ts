/**
 * Compute one atom AND persist it as a retrievable instance.
 *
 * This is what "promote" means on a surface block: a promoted answer outlives the
 * session, so it has to exist somewhere other than React state.
 */
import { handleAtom } from "../handler";

export async function POST(request: Request) {
  return handleAtom(request, true);
}
