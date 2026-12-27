import React, {useState} from 'react';
import {Alert, Linking, Pressable, Text, View, useWindowDimensions} from 'react-native';
import {WebView} from 'react-native-webview';

function openLink(url: string) {
  if (/^(https?:\/\/|mailto:)/i.test(url)) {
    void Linking.openURL(url).catch(()=>Alert.alert('Unable to open link', 'No compatible app was found.'));
  }
}

export function MessageBody({message,color,accent}: {
  message: {readerHtml?:string;bodyText:string}; color:string; accent:string;
}) {
  const [images,setImages]=useState(false);
  const [plain,setPlain]=useState(false);
  const {height}=useWindowDimensions();
  const html=message.readerHtml;
  const label={color:accent,fontSize:13,fontWeight:'600' as const,paddingVertical:12};
  return <View style={{marginTop:6}}>
    {html && <View style={{flexDirection:'row',gap:18,justifyContent:'flex-end',flexWrap:'wrap'}}>
      {!plain && !images && /<img [^>]*src="https:/i.test(html) &&
        <Pressable accessibilityRole="button" onPress={()=>setImages(true)}><Text style={label}>Show images</Text></Pressable>}
      <Pressable accessibilityRole="button" onPress={()=>setPlain(!plain)}>
        <Text style={label}>{plain?'Formatted email':'Plain text'}</Text>
      </Pressable>
    </View>}
    {html && !plain ?
      <View style={{height:Math.min(560,Math.max(240,height*0.57)),borderRadius:10,overflow:'hidden'}}>
        <WebView source={{html:images?html.replace("img-src 'none'", "img-src https:"):html}}
          javaScriptEnabled={false} domStorageEnabled={false} allowFileAccess={false}
          thirdPartyCookiesEnabled={false} mixedContentMode="never" nestedScrollEnabled
          originWhitelist={['*']} onOpenWindow={event=>openLink(event.nativeEvent.targetUrl)}
          onShouldStartLoadWithRequest={({url})=>{
            if (url==='about:blank') return true;
            openLink(url);
            return false;
          }} onError={()=>setPlain(true)} />
      </View> :
      <Text selectable style={{color,fontSize:16,lineHeight:23,marginTop:5}}>
        {message.bodyText.split(/(https?:\/\/[^\s<>"]+)/gi).map((part,i)=>i%2 ?
          <Text key={i} accessibilityRole="link" style={{color:accent,textDecorationLine:'underline'}}
            onPress={()=>openLink(part)}>{part}</Text>:part)}
      </Text>}
  </View>;
}
