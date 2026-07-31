import { GoogleSignin } from '@react-native-google-signin/google-signin';

export const configureGoogleSignIn = () => {
  GoogleSignin.configure({
    scopes: ['https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile'],
    webClientId: '308566435476-mkic524iktgtaj7umm7rlrq4svru3ag0.apps.googleusercontent.com',
    offlineAccess: true,
  });
};