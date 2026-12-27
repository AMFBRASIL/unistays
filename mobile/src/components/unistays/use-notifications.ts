import { buildNotifications } from './notifications';
import { useUnistays } from './store';
export function useNotifications(audience:'manager'|'guest') {
 const {orders,serviceRequests,checkins,reviews,messages,conversations,property}=useUnistays();
 return buildNotifications({orders,requests:serviceRequests,checkins,reviews,messages,conversations,property}).filter(notification=>notification.audience===audience);
}
