using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Threading;
using System.Threading.Tasks;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using Uia;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Web.Script.Serialization;
[assembly: AssemblyTitle("HuaCi · Windows 选区助手")]
[assembly: AssemblyVersion("3.1.1.0")]
namespace HuaCi {
  static class Selection {
    const string Host="cn.huaci.selection";
    static string Folder=Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
    static string PathFor(bool edge){return @"Software\"+(edge?@"Microsoft\Edge":@"Google\Chrome")+@"\NativeMessagingHosts\"+Host;}
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static string Manifest(bool edge){return Path.Combine(Folder,edge?"huaci-edge.json":"huaci-chrome.json");}
    static bool Valid(string id){return System.Text.RegularExpressions.Regex.IsMatch(id,@"^[a-p]{32}$");}
    static string Origin(string id){return "chrome-extension://"+id+"/";}
    static void Register(bool edge,string id,bool remove){
      var file=Manifest(edge);var path=PathFor(edge);
      using(var key=Registry.CurrentUser.OpenSubKey(path)){
        if(key!=null&&!String.Equals((string)key.GetValue(""),file,StringComparison.OrdinalIgnoreCase))
          throw new Exception("另一个位置已有助手，请先在原目录解除注册。");
      }
      if(remove){
        Registry.CurrentUser.DeleteSubKey(path,false);
        MessageBox.Show("已解除当前浏览器的助手注册。请在扩展中关闭连接。");return;
      }
      if(!Valid(id))throw new Exception("请从划词 AI 的设置页复制 32 位扩展 ID。");
      File.WriteAllText(file,Json.Serialize(new {name=Host,description="HuaCi selection",path=Application.ExecutablePath,type="stdio",allowed_origins=new[]{Origin(id)}}),new UTF8Encoding(false));
      using(var key=Registry.CurrentUser.CreateSubKey(path))key.SetValue("",file,RegistryValueKind.String);
      MessageBox.Show("已注册。请回到划词 AI 设置，勾选连接助手并保存。此目录需要保留在原处。");
    }
    static void Setup(){
      var form=new Form(){Text="划词 AI 3.0  ·  Windows 选区助手",StartPosition=FormStartPosition.CenterScreen,
        ClientSize=new Size(485,283),FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,
        Font=new Font("Microsoft YaHei UI",10),BackColor=Color.White};
      var title=new Label(){Text="连接浏览器中的划词 AI",Location=new Point(24,20),Size=new Size(425,35),Font=new Font(form.Font.FontFamily,15,FontStyle.Bold)};
      var desc=new Label(){Text="选择要使用的浏览器，粘贴扩展设置中显示的 ID。只会写入当前用户的本机消息注册项，不添加开机启动。",Location=new Point(26,66),Size=new Size(437,52)};
      var browser=new ComboBox(){Location=new Point(26,123),Width=112,DropDownStyle=ComboBoxStyle.DropDownList};
      browser.Items.AddRange(new[]{"Chrome","Edge"});browser.SelectedIndex=0;
      var id=new TextBox(){Location=new Point(145,123),Width=311,MaxLength=64};
      var help=new Label(){Text="按 Ctrl + Alt + Q 读取前台选区，先预览，再选择处理方式。",Location=new Point(26,164),Size=new Size(438,31)};
      var ok=new Button(){Text="注册助手",Location=new Point(327,211),Size=new Size(128,42),BackColor=Color.FromArgb(76,77,212),ForeColor=Color.White,FlatStyle=FlatStyle.Flat};
      var del=new Button(){Text="解除注册",Location=new Point(181,211),Size=new Size(128,42)};
      EventHandler handler=(s,e)=>{try{Register(browser.SelectedIndex==1,id.Text.Trim(),s==del);}catch(Exception error){MessageBox.Show(error.Message);}};
      ok.Click+=handler;del.Click+=handler;
      form.Controls.AddRange(new Control[]{title,desc,browser,id,help,ok,del});
      Application.Run(form);
    }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint mods,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
    static string ReadSelection(IntPtr target){
      try{
        if(target==IntPtr.Zero||target!=GetForegroundWindow())return "";
        IUIAutomation automation=new CUIAutomation();
        IUIAutomationElement node=automation.GetFocusedElement();
        // Reject stale focus reports from other windows.
        bool matched=false;
        for(var ancestor=node;ancestor!=null;ancestor=automation.ControlViewWalker.GetParentElement(ancestor)){
          if(ancestor.CurrentNativeWindowHandle==target){matched=true;break;}
          if(ancestor.CurrentControlType==50032||ancestor.CurrentIsPassword!=0)return "";
        }
        if(!matched)return "";
        return ReadRanges(automation,node,()=>target==GetForegroundWindow());
      }catch{return "";}
    }
    internal static string ReadRanges(IUIAutomation automation,IUIAutomationElement node,Func<bool> current){
      try{
        for(int i=0;node!=null&&i<8;i++){
          if(node.CurrentIsPassword!=0||!current())return "";
          int type=node.CurrentControlType;
          if(type==50032)break;
          var t=node.GetCurrentPattern(10014) as IUIAutomationTextPattern;
          if(t!=null&&(int)t.SupportedTextSelection!=0){
            var ranges=t.GetSelection();var all=new StringBuilder();
            for(int j=0;j<ranges.Length;j++){
              var part=ranges.GetElement(j).GetText(-1);
              if(String.IsNullOrWhiteSpace(part))continue;
              if(all.Length>0)all.AppendLine();
              all.Append(part);
              if(all.Length>12000)return "";
            }
            if(all.Length>0)return current()?all.ToString():"";
          }
          if(type==50004||type==50030)break;
          node=automation.ControlViewWalker.GetParentElement(node);
        }
      }catch{}
      return "";
    }
    static readonly Stream Output=Console.OpenStandardOutput();
    static void Send(object data){
      try{
        var raw=Encoding.UTF8.GetBytes(Json.Serialize(data));
        Output.Write(BitConverter.GetBytes(raw.Length),0,4);
        Output.Write(raw,0,raw.Length);Output.Flush();
      }catch{Environment.Exit(0);}
    }
    class Hotkey:NativeWindow {
      bool busy=false;
      public Hotkey(){
        CreateHandle(new CreateParams(){Parent=new IntPtr(-3)});
        if(RegisterHotKey(Handle,31,0x4003,0x51))Send(new{ready="Ctrl + Alt + Q"});else Send(new{error="conflict"});
      }
      async void ProcessSelection(){
        if(busy)return;busy=true;
        try{
          IntPtr target=GetForegroundWindow();
          var work=Task.Run(()=>ReadSelection(target));
          await Task.WhenAny(work,Task.Delay(1800));
          if(target==GetForegroundWindow())Send(new{text=work.IsCompleted&&!work.IsFaulted?work.Result:""});
        }finally{busy=false;}
      }
      protected override void WndProc(ref Message m){
        if(m.Msg==0x0312&&m.WParam.ToInt32()==31)ProcessSelection();else base.WndProc(ref m);
      }
      public void Close(){UnregisterHotKey(Handle,31);DestroyHandle();}
    }
    [STAThread] static void Main(string[] args){
      if(args.Length>0&&args[0]=="--self-test"){
        if(!Valid(new string('b',32))||Valid("wrong"))Environment.Exit(1);
        Send(new{ready="Ctrl + Alt + Q"});return;
      }
      if(args.Length==1&&args[0]=="--selection"&&Console.IsOutputRedirected){
        var target=GetForegroundWindow();var value=Task.Run(()=>ReadSelection(target)).Result;
        var bytes=Encoding.UTF8.GetBytes(value);
        Output.Write(bytes,0,bytes.Length);Output.Flush();return;
      }
      Application.EnableVisualStyles();
      if(args.Length==0){Setup();return;}
      if(!System.Text.RegularExpressions.Regex.IsMatch(args[0],@"^chrome-extension://[a-p]{32}/$")||!Console.IsInputRedirected||!Console.IsOutputRedirected)return;
      bool allowed=false;
      foreach(bool edge in new[]{false,true}){
        var f=Manifest(edge);if(!File.Exists(f))continue;
        try{if(File.ReadAllText(f).Contains("\""+args[0]+"\""))allowed=true;}catch{}
      }
      if(!allowed)return;
      SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
      var hotkey=new Hotkey();
      Task.Run(()=>{try{var input=Console.OpenStandardInput();while(input.ReadByte()>=0){}}finally{Environment.Exit(0);}});
      Application.Run();hotkey.Close();
    }
  }
}

