import { NextRequest } from 'next/server';
import { dispatchApiRoute, type ApiCatchAllContext } from '@/lib/api-route-dispatcher';
import * as config from '@/lib/api-routes/pulsar/config';
import * as download from '@/lib/api-routes/pulsar/download';
import * as heartbeat from '@/lib/api-routes/pulsar/heartbeat';
import * as me from '@/lib/api-routes/pulsar/me';
import * as register from '@/lib/api-routes/pulsar/register';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const routes = {
  config: { GET: config.GET },
  download: { GET: download.GET },
  heartbeat: { POST: heartbeat.POST },
  me: { GET: me.GET },
  register: { POST: register.POST },
};

export function GET(req: NextRequest, context: ApiCatchAllContext) {
  return dispatchApiRoute(req, context, routes);
}

export function POST(req: NextRequest, context: ApiCatchAllContext) {
  return dispatchApiRoute(req, context, routes);
}

export function OPTIONS(req: NextRequest, context: ApiCatchAllContext) {
  return dispatchApiRoute(req, context, routes);
}
