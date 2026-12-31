package com.marcusdhaynes.calliopen;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
public final class CalliopenOfficialPinFixture{
 static String pin()throws Exception{KeyPairGenerator g=KeyPairGenerator.getInstance("EC");g.initialize(new ECGenParameterSpec("secp256r1"));return Base64.getEncoder().encodeToString(g.generateKeyPair().getPublic().getEncoded());}
 static void req(boolean value){if(!value)throw new AssertionError("unexpected channel selection");}
 public static void main(String[]args)throws Exception{
  String calliopen=pin(),other=pin();
  req(!SurChannel.select(false,calliopen,"").enabled);
  req(!SurChannel.select(true,SurChannel.LEGACY_PIN,"").enabled);
  req(!SurChannel.select(true,SurChannel.METABOLIC_PIN,"").enabled);
  req(!SurChannel.select(true,other,other).enabled);
  req(!SurChannel.select(true,calliopen,"invalid").enabled);
  req(SurChannel.select(true,calliopen,other).enabled);
  req(SurChannel.select(true,calliopen,SurChannel.LEGACY_PIN+","+SurChannel.METABOLIC_PIN+","+other).enabled);
  req(SurChannel.select(true,calliopen,other).manifestUrl.equals("https://marcusdhaynes.github.io/Calliopen/sur-v2/stable.json"));
  req(SurChannel.select(true,calliopen,other).keyId.equals("calliopen-sur-2026-1"));
  System.out.println("PASS native factory disabled and CALLIOPEN v2 refuses shared/live MeTABolic or any supplied reviewed other-app public pin.");
 }
}
