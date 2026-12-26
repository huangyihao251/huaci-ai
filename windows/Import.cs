using System;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
class ImportTypeLib : ITypeLibImporterNotifySink {
    [DllImport("oleaut32.dll", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void LoadTypeLibEx(string filename, int regkind, out ITypeLib lib);
    public void ReportEvent(ImporterEventKind kind, int number, string text) {}
    public Assembly ResolveRef(object typeLib) {return null;}
    static void Main(){
        ITypeLib lib;
        LoadTypeLibEx(System.IO.Path.Combine(Environment.SystemDirectory,"UIAutomationCore.dll"),2,out lib);
        var a=new TypeLibConverter().ConvertTypeLibToAssembly(lib,"Uia.dll",TypeLibImporterFlags.None,new ImportTypeLib(),null,null,"Uia",null);
        a.Save("Uia.dll");
    }
}
