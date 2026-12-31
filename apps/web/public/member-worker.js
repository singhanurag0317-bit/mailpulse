// No fetch handler or mailbox cache. The subscription is tied to this browser.
self.addEventListener('push',event=>{
  if(!event.data)return;
  const message=event.data.json();
  event.waitUntil(self.registration.showNotification(message.test===true?'MailPulse · Notification test':'MailPulse · New email',{
    body:message.body,tag:message.tag,icon:'/beta/icon?size=192'
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/beta?view=inbox'));
});
