using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
class TestSelection{
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [STAThread] static void Main(){
    var app=new Application();
    var edit=new TextBox{Text="HuaCi sample selection",Margin=new Thickness(12)};
    var pw=new PasswordBox{Password="private sample",Margin=new Thickness(12)};
    var panel=new StackPanel();panel.Children.Add(edit);panel.Children.Add(pw);
    var form=new Window{Title="HuaCi selection check",Content=panel,Width=420,Height=160,Topmost=true};
    form.ContentRendered+=async (sender,ev)=>{
      try{
        var hwnd=new WindowInteropHelper(form).Handle;
        for(int n=0;n<3;n++){
          form.Activate();SetForegroundWindow(hwnd);
          if(n==2){pw.Focus();pw.SelectAll();}
          else {edit.Focus();edit.Select(6,n==0?6:0);}
          await Task.Delay(180);
          if(GetForegroundWindow()!=hwnd){Console.WriteLine("Fixture lost focus");Environment.ExitCode=3;return;}
          var text=await Probe();
          bool pass=n==0?text=="sample":text=="";
          Console.WriteLine("Case "+n+" passed: "+pass+" focus retained: "+(GetForegroundWindow()==hwnd));
          if(!pass)Environment.ExitCode=1;
        }
      }catch{Environment.ExitCode=2;}finally{form.Close();}
    };
    app.Run(form);
 }
 static async Task<string> Probe(){
    var psi=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"HuaCiSelection.exe"),"--selection"){
      UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,StandardOutputEncoding=Encoding.UTF8};
    using(var p=Process.Start(psi)){
      string text=await p.StandardOutput.ReadToEndAsync();p.WaitForExit();if(p.ExitCode!=0)throw new Exception("Selection helper failed");return text;
    }
 }
}
