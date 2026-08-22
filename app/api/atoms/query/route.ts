import { handleAtom } from "../handler";

export async function POST(request: Request) {
  return handleAtom(request, false);
}
